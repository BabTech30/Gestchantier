// Fonction Supabase « rappels » : remet les notifications aux téléphones.
//
// Deux usages :
//   1. Le minuteur de la base (reminders_tick, toutes les 5 minutes) l'appelle avec un secret
//      → elle envoie les rappels en attente.
//   2. Une personne connectée demande « Recevoir un essai » depuis l'appli
//      → elle envoie une notification d'essai sur ses propres appareils.
// Elle ne renvoie jamais de données, et n'écrit qu'à des services de notification connus.
// À déployer SANS vérification automatique du jeton : elle fait ses propres contrôles ci-dessous.

import { generateVapidKeys, sendPush, type Device, type Vapid } from "./webpush.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
// Sites autorisés à appeler la fonction depuis un navigateur (séparés par des virgules)
const ORIGINS = (Deno.env.get("APP_ORIGINS") ?? "https://gestchantier-app.netlify.app,https://gestchantier.babtech.fr")
  .split(",").map((s) => s.trim()).filter(Boolean);
// Contact de l'expéditeur, exigé par les services de notification
const SUBJECT = Deno.env.get("PUSH_SUBJECT") ?? ORIGINS[0];

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(origin) ? origin : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const reply = (req: Request, status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

async function rpc(fn: string, args: unknown = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message ?? `${fn} : erreur ${res.status}`);
  return data;
}

// Clés de signature : créées à la première utilisation, puis relues dans la base
async function loadConfig(): Promise<{ vapid: Vapid; cronSecret: string }> {
  let cfg = await rpc("push_config_get");
  if (!cfg?.vapid_public || !cfg?.vapid_private) {
    const keys = await generateVapidKeys();
    cfg = await rpc("push_config_init", { p_public: keys.publicKey, p_private: keys.privateKey });
  }
  return { vapid: { subject: SUBJECT, publicKey: cfg.vapid_public, privateKey: cfg.vapid_private }, cronSecret: cfg.cron_secret ?? "" };
}

// Comparaison en temps constant (ne laisse pas deviner le secret caractère par caractère)
async function sameSecret(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest("SHA-256", enc.encode(s))));
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}

type Job = Device & { message: unknown };
async function deliver(jobs: Job[], vapid: Vapid) {
  const ok = new Set<string>(), dead = new Set<string>();
  let failed = 0;
  for (let i = 0; i < jobs.length; i += 20) {
    const results = await Promise.all(jobs.slice(i, i + 20).map((j) => sendPush(j, j.message, vapid)));
    results.forEach((r, k) => {
      const endpoint = jobs[i + k].endpoint;
      if (r === "ok") ok.add(endpoint); else if (r === "dead") dead.add(endpoint); else failed++;
    });
  }
  if (ok.size || dead.size) await rpc("push_report", { p_ok: [...ok], p_dead: [...dead] });
  return { sent: ok.size, removed: dead.size, failed };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "POST") return reply(req, 405, { error: "Méthode non autorisée" });
  if (!SUPABASE_URL || !SERVICE_KEY) return reply(req, 500, { error: "Fonction mal configurée" });

  const secret = req.headers.get("x-cron-secret");
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (secret === null && !token) return reply(req, 401, { error: "Non autorisé" });

  try {
    // 1. Le minuteur de la base
    if (secret !== null) {
      const { vapid, cronSecret } = await loadConfig();
      if (!(await sameSecret(secret, cronSecret))) return reply(req, 401, { error: "Non autorisé" });
      const rows: Array<Device & { kind: string; title: string; body: string; url: string }> = await rpc("push_outbox");
      const jobs = rows.map((r) => ({
        endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth,
        message: { title: r.title, body: r.body, url: r.url, tag: r.kind },
      }));
      return reply(req, 200, await deliver(jobs, vapid));
    }

    // 2. Une personne connectée qui demande un essai sur ses propres appareils
    const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` } });
    const user = who.ok ? await who.json() : null;
    await (who.ok ? Promise.resolve() : who.body?.cancel());
    if (!user?.id) return reply(req, 401, { error: "Non autorisé" });
    const { vapid } = await loadConfig();

    let devices: Device[];
    try {
      devices = await rpc("push_test_targets", { p_user: user.id });
    } catch (e) {
      return reply(req, 429, { error: (e as Error).message });
    }
    if (!devices.length) return reply(req, 200, { sent: 0, removed: 0, failed: 0, devices: 0 });
    const message = { title: "GestChantier", body: "Essai réussi : les rappels arriveront ici.", url: "dashboard", tag: "test" };
    const result = await deliver(devices.map((d) => ({ ...d, message })), vapid);
    return reply(req, 200, { ...result, devices: devices.length });
  } catch (e) {
    console.error("rappels :", (e as Error).message);
    return reply(req, 500, { error: "Erreur interne" });
  }
});
