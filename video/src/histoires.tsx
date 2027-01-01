// Les cinq vidéos courtes du village : ce qu'on voit, calé sur la voix. at(phrase, "mot") donne l'instant où le mot est dit.
import React from "react";
import { AbsoluteFill, interpolate, Sequence, staticFile, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import { Background, clamp, Cta, fontFamily, HookScene, INK, Label, Phone, Pop, useTime } from "./Ad";
import { Sous, tout, vers, World, type Cam, type Etat, type Rond } from "./Monde";
import { lire, type Lu, type Recit } from "./recit";
import type { Hook, Ring, Shot } from "./videos";
import zv from "./zones-village.json";
import zl from "./zones-lien.json";
import resolution from "./voix/resolution.json";
import jeu from "./voix/jeu.json";
import maison from "./voix/maison.json";
import ticket from "./voix/ticket.json";
import lien from "./voix/lien.json";

export const RECITS: Record<string, Recit> = { resolution, jeu, maison, ticket, lien };
const Z: Record<string, Ring> = { ...zv, ...zl };
const zone = (n: string) => { if (!Z[n]) throw new Error("Zone inconnue : " + n); return Z[n]; };
const centre = (n: string) => ({ x: zone(n).x + zone(n).w / 2, y: zone(n).y + zone(n).h / 2 });
const cadre = (n: string, zoom = 1) => ({ fx: centre(n).x, fy: centre(n).y, zoom, ring: zone(n) });

type Son = { t: number; f: "pop" | "whoosh" | "tick" | "ding"; v?: number };
type Scene = { from: number; to: number; cams: Cam[]; etats: Etat[]; ronds?: Rond[]; cache?: { lieux: string[]; from?: number; to: number }[] };
type Histoire = { hook?: Hook; hookEnd?: number; mondes?: Scene[]; tels?: { shots: Shot[]; end: number }[]; plus?: React.ReactNode; cta: number; sons?: Son[] };
const PLEIN = { left: 0, top: 0, width: 1080, height: 1920, fy: 0.36 };
const SITE = "site:p-1";
// le chantier et son étiquette (« étage 2 sur 6 ») dans le cadre
const surSite = (t: number, d?: number): Cam => ({ t, x: 262, y: 188, w: 188, d });

// Une pastille en haut de l'écran, qui change avec le temps (l'étape qu'on vient de finir)
const Etapes: React.FC<{ liste: { t: number; texte: string }[]; to: number }> = ({ liste, to }) => {
  const t = useTime();
  if (t < liste[0].t || t > to) return null;
  let k = 0;
  while (k + 1 < liste.length && liste[k + 1].t <= t) k++;
  return (
    <Pop key={k} at={liste[k].t} style={{ left: 0, right: 0, top: 128, display: "flex", justifyContent: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 22, background: "#ffffff", color: "#0f172a", fontWeight: 900, fontSize: 52, padding: "20px 40px 20px 24px", borderRadius: 999, boxShadow: "0 18px 50px rgba(0,0,0,0.3)" }}>
        <div style={{ width: 68, height: 68, borderRadius: "50%", background: "#10b981", position: "relative" }}>
          <div style={{ position: "absolute", left: 24, top: 14, width: 18, height: 32, borderRight: "9px solid #fff", borderBottom: "9px solid #fff", rotate: "45deg", boxSizing: "border-box" }} />
        </div>
        {liste[k].texte}
      </div>
    </Pop>
  );
};

const HISTOIRES: Record<string, (r: Lu) => Histoire> = {
  // 1. La bonne résolution de janvier
  resolution: ({ at }) => {
    const v = at(2) - 0.15, tel = at(4) - 0.2, cta = at(5) - 0.12;
    return {
      hook: { kind: "notes", headline: ["Résolution", "2027"], notes: [
        { t: at(1) - 0.05, text: "« T'es où demain ? »", x: 80, y: 700, rot: -4 },
        { t: at(1, "gérer"), text: "« Il manque des plaques »", x: 130, y: 880, rot: 3 },
        { t: at(1, "SMS") - 0.1, text: "« Le devis ??? »", x: 400, y: 1060, rot: -3 } ] },
      hookEnd: v,
      mondes: [{ from: v, to: tel + 0.1, etats: [{ t: v, k: "e1" }],
        cams: [{ t: v, x: 195, y: 200, w: 170 }, tout(v + 0.1, 250, 1.3), vers(at(3, "planning") - 0.2, "planning", 2.1, 0.4), vers(at(3, "dépôt") - 0.2, "materials", 1.7, 0.4), vers(at(3, "atelier") - 0.2, "tools", 1.8, 0.4), vers(at(3, "équipe") - 0.2, "team", 2.3, 0.4), tout(at(3, "chaque") - 0.1, 250, 0.8)],
        ronds: [
          { t: at(3, "planning"), to: at(3, "dépôt") - 0.2, lieu: "planning", texte: "Le planning" }, { t: at(3, "dépôt"), to: at(3, "atelier") - 0.2, lieu: "materials", texte: "Le dépôt" },
          { t: at(3, "atelier"), to: at(3, "équipe") - 0.2, lieu: "tools", texte: "L'atelier" }, { t: at(3, "équipe"), to: at(3, "chaque") - 0.1, lieu: "team", texte: "L'équipe" },
          { t: at(3, "dit"), to: tel, lieu: "materials" }, { t: at(3, "dit") + 0.3, to: tel, lieu: "tools" }] }],
      tels: [{ end: cta, shots: [
        { t: tel, img: "v-accueil", label: "Ce matin : à régler", fy: 0.78, zoom: 1, ring: zone("geste") },
        { t: at(4, "règle"), img: "v-accueil-apres", cont: true, tap: centre("geste"), label: "C'est réglé", fy: 0.74, zoom: 1 }] }],
      cta,
    };
  },
  // 2. « Tu joues encore ? »
  jeu: ({ at }) => {
    const v = at(2) - 0.15, cta = at(6) - 0.12;
    return {
      tels: [{ end: v, shots: [{ t: -0.7, img: "v-village", label: "Un jeu ?", fy: 0.3, zoom: 1 }, { t: at(1) - 0.05, img: "v-village", label: "Non : mes chantiers", fy: 0.34, zoom: 1.12 }] }],
      mondes: [{ from: v, to: cta, cache: [{ lieux: ["projects", "messages", "todos"], from: v + 0.5, to: at(3) - 0.1 }],
        etats: [{ t: v, k: "e1" }, { t: at(2, "Un"), k: "e2" }, { t: at(2, "étape"), k: "e3" }, { t: at(2, "finie"), k: "e4" }],
        cams: [tout(v, 250), surSite(v + 0.05, 0.7), vers(at(3) - 0.25, "team", 1.9, 0.5), vers(at(4) - 0.25, "tools", 1.7, 0.5), tout(at(5) - 0.1, 250, 1)],
        ronds: [{ t: at(2) + 0.2, to: at(2, "Un") - 0.1, lieu: SITE }, { t: at(2, "Un"), to: at(2, "Un") + 0.4, lieu: SITE }, { t: at(2, "étape"), to: at(2, "étape") + 0.4, lieu: SITE }, { t: at(2, "finie"), to: at(2, "finie") + 0.5, lieu: SITE },
          { t: at(3) + 0.2, to: at(4) - 0.3, lieu: "team", texte: "L'équipe" }, { t: at(4) + 0.2, to: at(5) - 0.15, lieu: "tools", texte: "L'atelier" }] }],
      cta,
    };
  },
  // 3. L'immeuble qui monte
  maison: ({ at }) => {
    const cta = at(9) - 0.12, n = [2, 3, 4, 5, 6].map((s) => at(s));
    const noms = ["Plafond de la cuisine", "Isolation des chambres", "Bandes et enduits", "Salle de bain", "Finitions"];
    return {
      mondes: [{ from: -1, to: cta, cache: [{ lieux: ["projects", "messages", "todos"], to: at(7, "devient") - 0.25 }],
        etats: [{ t: -1, k: "e1" }, ...n.map((t, i) => ({ t, k: "e" + (i + 2) })), { t: at(7, "livres"), k: "livre" }],
        cams: [surSite(-1), { t: at(7, "devient") - 0.25, x: 92, y: 588, w: 215, d: 0.8 }, tout(at(8) - 0.1, 250, 1.1)],
        ronds: [{ t: 0.1, to: at(1) - 0.1, lieu: SITE }, ...n.map((t) => ({ t, to: t + 0.42, lieu: SITE })), { t: at(7, "maison") - 0.1, to: at(8) - 0.2, lieu: [100, 560, 30, 44], texte: "Livré" }] }],
      plus: <Etapes to={at(7) - 0.15} liste={[{ t: at(1, "étape") - 0.1, texte: "Cloisons du séjour" }, ...n.map((t, i) => ({ t, texte: noms[i] }))]} />,
      sons: n.map((t) => ({ t, f: "ding" as const, v: 0.22 })),
      cta,
    };
  },
  // 4. Les tickets de l'année
  ticket: ({ at }) => {
    const tel = at(2) - 0.15, v = at(4) - 0.15, tel2 = at(5) - 0.15, cta = at(6) - 0.12, pas = (at(4, "justificatif") - at(4, "ticket")) / 4;
    return {
      hook: { kind: "bubbles", from: "Ton comptable", main: "Il me faut tous les tickets de l'année.", notes: [{ t: at(1) - 0.05, text: "Ils sont où ?", x: 560, y: 900, rot: 0 }, { t: at(1, "Au") - 0.05, text: "Au fond du camion ?", x: 330, y: 1060, rot: 0 }] },
      hookEnd: tel,
      tels: [
        { end: v, shots: [
          { t: tel, img: "v-ticket", label: "Cette année : une photo", fy: 0.42, zoom: 1 },
          { t: at(3, "type") - 0.15, img: "v-ticket", label: "Un type", ...cadre("ticket-types", 1.05) },
          { t: at(3, "c'est") - 0.1, img: "v-ticket", label: "Un geste", ...cadre("ticket-ranger", 1) },
          { t: at(3, "rangé"), img: "v-ticket-range", cont: true, tap: centre("ticket-ranger"), label: "C'est rangé", fy: 0.2, zoom: 1 }] },
        { end: cta, shots: [
          { t: tel2, img: "v-compta", label: "Pour ton comptable", ...cadre("compta-envoyer", 1) },
          { t: at(5, "PDF") - 0.1, img: "v-compta-pdf", cont: true, tap: centre("compta-envoyer"), label: "Le PDF est prêt", fy: 0.62, zoom: 1 }] }],
      mondes: [{ from: v, to: tel2 + 0.1, cams: [vers(v, "accounting", 1.55)], ronds: [{ t: v + 0.3, to: at(4, "ticket") - 0.1, lieu: "accounting", texte: "La comptabilité" }],
        etats: [{ t: v, k: "t1" }, ...["t2", "t3", "e1", "ticket"].map((k, i) => ({ t: at(4, "ticket") + pas * (i + 1), k }))] }],
      sons: [1, 2, 3, 4].map((i) => ({ t: at(4, "ticket") + pas * i, f: "pop" as const, v: 0.3 })),
      cta,
    };
  },
  // 5. Le lien du sous-traitant
  lien: ({ at }) => {
    const tel = at(1) - 0.15, cta = at(6) - 0.12, oui = at(4, "fini") + 0.25;
    return {
      hook: { kind: "bubbles", from: "Martin Électricité", main: "Encore une appli à installer ? Non merci.", notes: [{ t: at(0, "jamais"), text: "Pas le temps.", x: 560, y: 960, rot: 0 }] },
      hookEnd: tel,
      tels: [{ end: cta, shots: [
        { t: tel, img: "v-lien", label: "Tu lui envoies un lien", ...cadre("lien-envoi", 1), fx: 0.5 },
        { t: at(2) - 0.1, img: "i-page", label: "Chez lui : une simple page", fy: 0.2, zoom: 1 },
        { t: at(3) - 0.1, img: "i-page", label: "Où, et quand", fx: 0.5, fy: 0.21, zoom: 1.12, ring: { x: 0.055, y: 0.152, w: 0.89, h: 0.125 } },
        { t: at(3, "Jamais") - 0.05, img: "i-page", label: "Jamais tes prix", fx: 0.5, fy: 0.21, zoom: 1.12 },
        { t: at(4) - 0.1, img: "i-page", label: "Ses photos", fx: 0.5, fy: 0.505, zoom: 1.05, ring: { x: 0.09, y: 0.476, w: 0.82, h: 0.062 } },
        { t: at(4, "appuie") - 0.1, img: "i-page", label: "« J'ai fini »", ...cadre("i-fini", 1.05), fx: 0.5 },
        { t: oui, img: "i-demande", cont: true, tap: centre("i-fini"), label: "« J'ai fini »", fx: 0.5, fy: 0.72, zoom: 1 },
        { t: oui + 0.75, img: "i-envoye", cont: true, tap: centre("i-oui"), label: "C'est envoyé", fx: 0.5, fy: 0.6, zoom: 1 },
        { t: at(5) - 0.1, img: "v-verifier", label: "Chez toi : tu vérifies", ...cadre("verifier-bon", 1), fy: 0.6 }] }],
      cta,
    };
  },
};

export const Film: React.FC<{ id: string }> = ({ id }) => {
  const { fps } = useVideoConfig();
  const t = useTime();
  const lu = React.useMemo(() => lire(RECITS[id]), [id]);
  const h = React.useMemo(() => HISTOIRES[id](lu), [id, lu]);
  const tels = h.tels ?? [], mondes = h.mondes ?? [];
  const sons: Son[] = [
    ...(h.hook?.notes ?? []).map((n) => ({ t: n.t, f: "pop" as const, v: 0.3 })),
    ...tels.flatMap((p) => [{ t: p.shots[0].t - 0.1, f: "whoosh" as const, v: 0.7 }, ...p.shots.slice(1).filter((s, k) => s.img !== p.shots[k].img).map((s) => ({ t: s.t, f: "tick" as const, v: 0.45 }))]),
    ...mondes.flatMap((m) => [{ t: m.from - 0.05, f: "whoosh" as const, v: 0.6 }, ...(m.ronds ?? []).filter((r) => r.texte).map((r) => ({ t: r.t, f: "pop" as const, v: 0.28 }))]),
    ...(h.sons ?? []), { t: h.cta - 0.1, f: "whoosh", v: 0.7 }, { t: h.cta + 0.12, f: "ding", v: 0.4 },
  ];
  // le bas s'assombrit : fort derrière le téléphone, léger sur le village
  const tel = Math.max(0, ...tels.map((p) => interpolate(t, [p.shots[0].t - 0.05, p.shots[0].t + 0.2, p.end, p.end + 0.25], [0, 1, 1, 0], clamp)));
  const vil = Math.max(0, ...mondes.map((m) => interpolate(t, [m.from, m.from + 0.25, m.to, m.to + 0.25], [0, 1, 1, 0], clamp)));
  return (
    <AbsoluteFill style={{ fontFamily, color: "#fff" }}>
      <Background />
      {mondes.map((m, k) => <World key={k} {...m} boite={PLEIN} />)}
      <div style={{ position: "absolute", left: 0, right: 0, top: 1130, bottom: 0, opacity: vil, background: "linear-gradient(to bottom, rgba(7,11,22,0) 0%, rgba(7,11,22,0.55) 38%, rgba(7,11,22,0.9) 100%)" }} />
      {tels.map((p, k) => <Phone key={k} shots={p.shots} end={p.end} />)}
      <div style={{ position: "absolute", left: 0, right: 0, top: 1090, bottom: 0, opacity: tel, background: `linear-gradient(to bottom, rgba(7,11,22,0) 0%, ${INK} 20%, ${INK} 100%)` }} />
      {h.hook ? <HookScene hook={h.hook} end={h.hookEnd ?? 0} /> : null}
      {tels.map((p, k) => <Label key={k} shots={p.shots} end={p.end} />)}
      {h.plus}
      <Cta at={h.cta} sub="Ton entreprise devient un village" />
      <Sous pages={lu.pages} top={1280} height={230} size={92} />
      <Audio src={staticFile(`voix/${id}.mp3`)} />
      {sons.filter((e) => e.t < lu.duration + 1).map((e, k) => (
        <Sequence key={k} from={Math.max(0, Math.round(e.t * fps))} layout="none">
          <Audio src={staticFile(`sons/${e.f}.wav`)} volume={e.v ?? 0.4} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

