// Fonction Supabase « intervention » : ce que la page de l'intervenant a le droit de faire, et rien d'autre.
//
//   { action: "ouvrir",  lien }                            → ses passages
//   { action: "fini" | "annuler", lien, passage, mot }     → « J'ai fini », « Je me suis trompé »
//   formulaire { lien, passage, photo, mot, fichier }      → une photo pour le journal du chantier
//
// Il n'a pas de compte : c'est le lien secret qui dit qui il est. Toutes les règles (à qui est le passage,
// jusqu'à quand, combien de photos) sont dans la base : fonctions ext_* de sql/026, appelables d'ici seulement.
// À déployer SANS vérification automatique du jeton.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
// Sites autorisés à appeler la fonction depuis un navigateur (séparés par des virgules)
const ORIGINS = (Deno.env.get("APP_ORIGINS") ?? "https://gestchantier-app.netlify.app,https://gestchantier.babtech.fr")
  .split(",").map((s) => s.trim()).filter(Boolean);
const BUCKET = "chantier-photos";
const MAX_PHOTO = 3 * 1024 * 1024;          // la page les réduit : elles font moins d'1 Mo
const TOKEN = /^[0-9a-f]{40}$/;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(origin) ? origin : ORIGINS[0],
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const reply = (req: Request, status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" } });

const auth = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };
async function rpc(fn: string, args: unknown) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${fn} : ${data?.message ?? res.status}`);
  return data;
}
async function storage(method: "POST" | "DELETE", path: string, file?: Uint8Array) {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method, headers: file ? { ...auth, "Content-Type": "image/jpeg", "x-upsert": "true" } : auth, body: file as BodyInit | undefined,
  });
  await res.body?.cancel();
  if (!res.ok) throw new Error(`photo, ${method} : ${res.status}`);
}

// Un mot : le formulaire double les retours à la ligne, et la base refuse le caractère nul ou un demi-émoji
const word = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/\r\n?/g, "\n").replaceAll("\u0000", "").slice(0, max).replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "") : null;

// Lire la demande en comptant : la taille annoncée peut mentir ou manquer. null = trop gros, on n'a pas tout lu.
async function read(req: Request, max: number): Promise<Uint8Array | null> {
  if (Number(req.headers.get("content-length") ?? 0) > max) return null;
  const parts: Uint8Array[] = []; let size = 0;
  for await (const part of req.body ?? []) { size += part.length; if (size > max) return null; parts.push(part); }
  const all = new Uint8Array(size); let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
}

async function photo(req: Request, body: Uint8Array) {
  let form: FormData;
  try { form = await new Response(body as BodyInit, { headers: { "Content-Type": req.headers.get("content-type") ?? "" } }).formData(); } catch { return reply(req, 400, { error: "Demande invalide" }); }
  const lien = form.get("lien"), passage = form.get("passage"), id = form.get("photo"), file = form.get("fichier");
  if (typeof lien !== "string" || !TOKEN.test(lien)) return reply(req, 200, { ok: false, why: "lien" });
  if (typeof passage !== "string" || !ID.test(passage) || typeof id !== "string" || !ID.test(id) || !(file instanceof File)) return reply(req, 400, { error: "Demande invalide" });
  if (file.size > MAX_PHOTO) return reply(req, 200, { ok: false, why: "image" });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < 100 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return reply(req, 200, { ok: false, why: "image" });   // un vrai JPEG, quoi que dise son nom

  const who = { p_token: lien, p_passage: passage, p_photo: id };
  const place = await rpc("ext_photo_start", who);
  if (!place.ok) return reply(req, 200, { ok: false, why: place.why });
  if (place.saved && !place.path) return reply(req, 200, { ok: true });   // effacée du journal depuis
  if (!place.saved) await storage("POST", place.path, bytes);
  const saved = await rpc("ext_photo_save", { ...who, p_path: place.path, p_text: word(form.get("mot"), 500) });   // déjà là : seulement son mot, s'il a changé
  if (!saved.ok) await storage("DELETE", place.path).catch((e) => console.error("intervention :", (e as Error).message));   // lien coupé ou passage vérifié pendant l'envoi
  return reply(req, 200, { ok: saved.ok, why: saved.why });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "POST") return reply(req, 405, { error: "Méthode non autorisée" });
  if (!SUPABASE_URL || !SERVICE_KEY) return reply(req, 500, { error: "Fonction mal configurée" });
  try {
    const form = (req.headers.get("content-type") ?? "").startsWith("multipart/form-data");
    const bytes = await read(req, form ? MAX_PHOTO + 10000 : 10000);
    if (!bytes) return reply(req, 413, { error: "Trop gros" });
    if (form) return await photo(req, bytes);
    let body = null;
    try { body = JSON.parse(new TextDecoder().decode(bytes)); } catch { /* demande invalide, plus bas */ }
    if (!body || typeof body !== "object") return reply(req, 400, { error: "Demande invalide" });
    if (typeof body.lien !== "string" || !TOKEN.test(body.lien)) return reply(req, 200, { ok: false, why: "lien" });
    if (body.action === "ouvrir") return reply(req, 200, await rpc("ext_open", { p_token: body.lien }));
    if ((body.action === "fini" || body.action === "annuler") && typeof body.passage === "string" && ID.test(body.passage)) {
      return reply(req, 200, await rpc("ext_report", { p_token: body.lien, p_passage: body.passage, p_action: body.action, p_text: word(body.mot, 500) }));
    }
    return reply(req, 400, { error: "Demande invalide" });
  } catch (e) {
    console.error("intervention :", (e as Error).message);
    return reply(req, 500, { error: "Erreur interne" });
  }
});
