// Les vidéos courtes tirées d'une vidéo de chantier filmée par le propriétaire (public/perso/, hors du dépôt).
// Un plan change sur un temps fort de la musique ; chaque plan porte une étiquette lisible sans le son ;
// la première seconde pose une question, la dernière demande la réponse en commentaire.
// Rien n'est dit sur le chantier qui ne se voie à l'image : les faits viennent du propriétaire, pas d'ici.
import React from "react";
import { AbsoluteFill, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import { AMBER, clamp, fontFamily, INK, OUT } from "./Ad";

export const TEMPS = 60 / 112;   // un temps de la musique (scripts/rythme.py)
type Ligne = { t: string; vif?: boolean };
type Plan = {
  de: number;        // où le plan commence dans la vidéo filmée, en secondes
  v: number;         // sa vitesse (1 = réelle)
  temps: number;     // sa durée, en temps de la musique
  zoom?: number;     // pour recadrer (on grossit depuis le haut de l'image)
  num?: number;      // un numéro devant l'étiquette
  texte?: Ligne[];   // l'étiquette du plan
  grand?: boolean;   // une accroche : en grand, plus haut
};
type Montage = { src: string; bandeau: string; plans: Plan[]; fin: Ligne[] };

const SRC = "perso/chantier-2.mp4";
export const CHANTIERS: Record<string, Montage> = {
  // Une question qui partage : on répond en commentaire
  "chantier-question": {
    src: SRC, bandeau: "Épisode 2 · La suite des travaux", fin: [{ t: "Dis-le en commentaire", vif: true }, { t: "La suite arrive" }],
    plans: [
      { de: 0.3, v: 1.25, temps: 4, grand: true, texte: [{ t: "La pierre :" }, { t: "tu gardes", vif: true }, { t: "ou tu caches ?" }] },
      { de: 3.3, v: 1.3, temps: 4, texte: [{ t: "La suite des travaux" }] },
      { de: 7.4, v: 1, temps: 2, texte: [{ t: "La poutre métallique" }] },
      { de: 8.8, v: 1, temps: 2, texte: [{ t: "La poutre métallique" }] },
      { de: 11.3, v: 1, temps: 4, zoom: 1.45, texte: [{ t: "La lumière par le toit" }] },
      { de: 13.5, v: 0.95, temps: 4, grand: true, texte: [{ t: "Et toi ?" }, { t: "Tu gardes", vif: true }, { t: "ou tu caches ?" }] },
      { de: 17.1, v: 0.6, temps: 4 },
    ],
  },
  // Trois détails numérotés : on vote avec un chiffre
  "chantier-details": {
    src: SRC, bandeau: "Chantier en cours", fin: [{ t: "1, 2 ou 3 ?", vif: true }, { t: "Dis-le en commentaire" }],
    plans: [
      { de: 3.3, v: 1.3, temps: 4, grand: true, texte: [{ t: "3 détails" }, { t: "de ce chantier.", }, { t: "Ton préféré ?", vif: true }] },
      { de: 13.5, v: 0.95, temps: 4, num: 1, texte: [{ t: "La pierre" }] },
      { de: 7.2, v: 1, temps: 4, num: 2, texte: [{ t: "La poutre métallique" }] },
      { de: 11.3, v: 1, temps: 4, zoom: 1.45, num: 3, texte: [{ t: "La fenêtre de toit" }] },
      { de: 0.3, v: 1.25, temps: 4, grand: true, texte: [{ t: "Alors ?" }, { t: "1, 2 ou 3 ?", vif: true }] },
      { de: 17.1, v: 0.6, temps: 4 },
    ],
  },
};
export const dureeChantier = (id: string) => CHANTIERS[id].plans.reduce((n, p) => n + p.temps, 0) * TEMPS;

// Des lignes de texte dans des cases, lisibles sur n'importe quelle image
const Cases: React.FC<{ lignes: Ligne[]; size: number; num?: number; age: number }> = ({ lignes, size, num, age }) => (
  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: size * 0.14 }}>
    {lignes.map((l, k) => {
      const a = age - k * 0.09;
      return (
        <div key={k} style={{ display: "flex", alignItems: "center", gap: size * 0.3, background: l.vif ? AMBER : "#fff", color: "#0f172a", fontWeight: 900, fontSize: size, lineHeight: 1, letterSpacing: -size / 40, padding: `${size * 0.24}px ${size * 0.42}px ${size * 0.28}px`, borderRadius: size * 0.26, whiteSpace: "nowrap", boxShadow: "0 18px 50px rgba(0,0,0,0.5)", opacity: interpolate(a, [0, 0.06], [0, 1], clamp), scale: interpolate(a, [0, 0.26], [0.6, 1], { ...clamp, easing: OUT }), rotate: `${interpolate(a, [0, 0.26], [k % 2 ? 4 : -4, 0], { ...clamp, easing: OUT })}deg` }}>
          {num && k === 0 ? <div style={{ width: size * 1.1, height: size * 1.1, margin: `${-size * 0.08}px 0 ${-size * 0.08}px ${-size * 0.16}px`, borderRadius: "50%", background: INK, color: AMBER, display: "flex", alignItems: "center", justifyContent: "center", fontSize: size * 0.8 }}>{num}</div> : null}
          {l.t}
        </div>
      );
    })}
  </div>
);

// Un plan : la vidéo filmée, recadrée si besoin, qui avance doucement vers le sujet
const Vue: React.FC<{ src: string; plan: Plan }> = ({ src, plan }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps, z = plan.zoom ?? 1;
  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: INK }}>
      <AbsoluteFill style={{ scale: z * interpolate(t, [0, 0.3, plan.temps * TEMPS], [1.09, 1.02, 1.07], clamp), transformOrigin: plan.zoom ? "50% 0%" : "50% 50%" }}>
        <OffthreadVideo src={staticFile(src)} muted trimBefore={Math.round(plan.de * fps)} playbackRate={plan.v} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </AbsoluteFill>
      {/* l'éclair du changement de plan */}
      <AbsoluteFill style={{ backgroundColor: "#fff", opacity: interpolate(t, [0, 0.14], [0.35, 0], clamp) }} />
    </AbsoluteFill>
  );
};
const Etiquette: React.FC<{ plan: Plan }> = ({ plan }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!plan.texte) return null;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: plan.grand ? 560 : 1230, display: "flex", justifyContent: "center" }}>
      <Cases lignes={plan.texte} size={plan.grand ? 118 : 84} num={plan.num} age={frame / fps - 0.04} />
    </div>
  );
};
// La fin : la question revient, une flèche montre les commentaires
const Fin: React.FC<{ lignes: Ligne[] }> = ({ lignes }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  return (
    <>
      <div style={{ position: "absolute", left: 0, right: 0, top: 640, display: "flex", justifyContent: "center" }}>
        <Cases lignes={lignes} size={88} age={t - 0.15} />
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: 1000 + 26 * Math.sin(t * 9), display: "flex", justifyContent: "center", opacity: interpolate(t, [0.5, 0.65], [0, 1], clamp) }}>
        <div style={{ width: 110, height: 110, borderRight: `30px solid ${AMBER}`, borderBottom: `30px solid ${AMBER}`, borderRadius: 14, rotate: "45deg", boxSizing: "border-box", filter: "drop-shadow(0 12px 24px rgba(0,0,0,0.6))" }} />
      </div>
    </>
  );
};

export const Chantier: React.FC<{ id: string }> = ({ id }) => {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const m = CHANTIERS[id];
  const total = dureeChantier(id);
  let temps = 0;
  const debuts = m.plans.map((p) => { const d = temps; temps += p.temps; return Math.round(d * TEMPS * fps); });
  const fin = Math.round(total * fps);
  return (
    <AbsoluteFill style={{ fontFamily, color: "#fff", backgroundColor: INK }}>
      {m.plans.map((p, k) => (
        <Sequence key={k} from={debuts[k]} durationInFrames={(debuts[k + 1] ?? fin) - debuts[k]}>
          <Vue src={m.src} plan={p} />
        </Sequence>
      ))}
      {/* de quoi lire le haut et le bas */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 420, background: "linear-gradient(to bottom, rgba(7,11,22,0.7), rgba(7,11,22,0))" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 620, background: "linear-gradient(to top, rgba(7,11,22,0.75), rgba(7,11,22,0))" }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 170, display: "flex", justifyContent: "center" }}>
        <div style={{ background: "rgba(7,11,22,0.78)", border: `3px solid ${AMBER}`, color: "#fff", fontWeight: 900, fontSize: 44, padding: "16px 38px", borderRadius: 999, letterSpacing: -0.5, whiteSpace: "nowrap", scale: interpolate(frame / fps, [0, 0.3], [1.3, 1], { ...clamp, easing: OUT }) }}>{m.bandeau}</div>
      </div>
      {m.plans.map((p, k) => (
        <Sequence key={k} from={debuts[k]} durationInFrames={(debuts[k + 1] ?? fin) - debuts[k]} layout="none">
          {k + 1 < m.plans.length ? <Etiquette plan={p} /> : <Fin lignes={m.fin} />}
        </Sequence>
      ))}
      <Audio src={staticFile("sons/rythme-court.mp3")} volume={(f) => interpolate(f / fps, [total - 0.9, total], [1, 0], clamp)} />
    </AbsoluteFill>
  );
};
