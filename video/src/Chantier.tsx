// Les vidéos courtes tirées d'une vidéo de chantier filmée par le propriétaire (public/perso/, hors du dépôt).
// Un plan change sur un temps fort de la musique ; chaque plan porte une étiquette lisible sans le son ;
// la première seconde pose une question, la dernière demande la réponse en commentaire.
// Rien n'est dit sur le chantier qui ne se voie à l'image : les faits viennent du propriétaire, pas d'ici.
import React from "react";
import { AbsoluteFill, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import { AMBER, clamp, fontFamily, INK, OUT } from "./Ad";
import { Sous } from "./Monde";
import { lire, type Recit } from "./recit";
import voixFilm from "./voix/chantier.json";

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
const Vue: React.FC<{ src: string; de: number; v: number; duree: number; zoom?: number }> = ({ src, de, v, duree, zoom }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps, z = zoom ?? 1;
  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: INK }}>
      <AbsoluteFill style={{ scale: z * interpolate(t, [0, 0.3, Math.max(0.4, duree)], [1.09, 1.02, 1.07], clamp), transformOrigin: zoom ? "50% 0%" : "50% 50%" }}>
        <OffthreadVideo src={staticFile(src)} muted trimBefore={Math.round(de * fps)} playbackRate={v} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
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
          <Vue src={m.src} de={p.de} v={p.v} duree={p.temps * TEMPS} zoom={p.zoom} />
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

// ---------- Le film du chantier : avant, après, avec une voix qui pose des questions ----------
// Tout est calé sur la voix (scripts/voix-village.py, « chantier ») : un plan par bout de phrase, la révélation sur « Disparue ».
export const RECIT_FILM: Recit = voixFilm;
export const FIN_FILM = 2.2;
const V1 = "perso/chantier-1.mp4", V2 = "perso/chantier-2.mp4";
type Prise = { t: number; src: string; de: number; a?: number; zoom?: number };   // de … a : le passage de la vidéo filmée ; sans `a`, vitesse réelle

const Moitie: React.FC<{ haut: boolean; src: string; de: number; titre: string; vif?: boolean }> = ({ haut, src, de, titre, vif }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: haut ? 0 : 964, height: 956, overflow: "hidden", translate: `${interpolate(t, [0, 0.28], [haut ? -1080 : 1080, 0], { ...clamp, easing: OUT })}px 0px` }}>
      <OffthreadVideo src={staticFile(src)} muted trimBefore={Math.round(de * fps)} playbackRate={0.6} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: haut ? "50% 0%" : "50% 45%", scale: interpolate(t, [0, 3], [1.04, 1.12], clamp) }} />
      <div style={{ position: "absolute", left: 50, top: haut ? 250 : 50, background: vif ? AMBER : "#fff", color: "#0f172a", fontWeight: 900, fontSize: 92, letterSpacing: -2, padding: "18px 44px 22px", borderRadius: 26, boxShadow: "0 18px 50px rgba(0,0,0,0.5)", scale: interpolate(t, [0.1, 0.4], [0.5, 1], { ...clamp, easing: OUT }), transformOrigin: "0 50%" }}>{titre}</div>
    </div>
  );
};

export const FilmChantier: React.FC = () => {
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const t = frame / fps;
  const lu = React.useMemo(() => lire(RECIT_FILM), []);
  const { at } = lu;
  const total = lu.duration + FIN_FILM;
  const h = React.useMemo(() => {
    const e = (k: number) => RECIT_FILM.sentences[k].e;
    const reel = e(4) + 0.2, revele = at(9, "disparue") - 0.08, moitie = at(13) - 0.12, apres = at(14) - 0.12, question = at(15) - 0.1, merci = e(17) + 0.3;
    const prises: Prise[] = [
      // l'accroche : la mezzanine, la main qui la montre, puis un éclair de la pièce vide
      { t: 0, src: V1, de: 30.2, a: 32.3 }, { t: at(1) - 0.05, src: V1, de: 32.5, a: 33.9 }, { t: at(1, "disparu") - 0.05, src: V2, de: 13.9, a: 14.5 },
      // avant
      { t: at(2) - 0.08, src: V1, de: 27.0, a: 28.6 }, { t: at(2, "monte") - 0.1, src: V1, de: 21.3, a: 24.8 },
      { t: at(3) - 0.08, src: V1, de: 34.0, a: 36.3 }, { t: at(3, "bois") - 0.25, src: V1, de: 36.8, a: 38.6 },
      { t: at(4) - 0.08, src: V1, de: 43.0, a: 44.3 },
      { t: reel, src: V1, de: 40.9 },   // sa vraie voix, avec son image
      { t: at(5) - 0.08, src: V1, de: 44.4, a: 46.4 }, { t: at(5, "plafond") - 0.2, src: V1, de: 46.6, a: 49.6 },
      { t: at(6) - 0.08, src: V1, de: 50.2, a: 53.6 },
      { t: at(7) - 0.08, src: V1, de: 58.0, a: 59.3 }, { t: at(7, "démonter") - 0.08, src: V1, de: 63.7, a: 65.0 }, { t: at(7, "puis") - 0.08, src: V1, de: 65.6, a: 69.4 },
      { t: at(8) - 0.12, src: V1, de: 72.0, a: 73.3 },
      // après
      { t: at(9) - 0.1, src: V1, de: 30.6, a: 31.5 }, { t: revele, src: V2, de: 3.3, a: 6.2 },
      { t: at(10) - 0.08, src: V2, de: 13.65, a: 14.3 },
      { t: at(11) - 0.08, src: V2, de: 2.3, a: 3.4 }, { t: at(11, "pierres") - 0.1, src: V2, de: 14.3, a: 15.4 },
      { t: at(12) - 0.08, src: V2, de: 7.2, a: 8.3 }, { t: at(12, "maintenant") - 0.08, src: V2, de: 8.3, a: 9.6 },
      { t: moitie, src: V2, de: 13.9, a: 14.2 },   // sous les deux moitiés
      { t: question, src: V2, de: 0.3, a: 3.0 },
      { t: at(16) - 0.08, src: V2, de: 8.9, a: 9.7 },
      { t: at(17) - 0.08, src: V2, de: 11.3, a: 13.2, zoom: 1.45 },
      { t: merci, src: V2, de: 17.1, a: 18.4 },
    ];
    const sons: { t: number; f: string; v: number }[] = [
      { t: at(1, "disparu") - 0.1, f: "whoosh", v: 0.5 }, { t: reel - 0.05, f: "tick", v: 0.5 }, { t: at(8) - 0.12, f: "whoosh", v: 0.6 },
      { t: revele - 0.02, f: "whoosh", v: 0.7 }, { t: revele + 0.08, f: "ding", v: 0.4 }, { t: moitie, f: "pop", v: 0.45 }, { t: apres, f: "pop", v: 0.45 }, { t: at(16), f: "pop", v: 0.4 }, { t: merci, f: "ding", v: 0.3 },
    ];
    return { e, reel, revele, moitie, apres, question, merci, prises, sons };
  }, [at]);
  const f = (s: number) => Math.round(s * fps);
  const apresVu = t >= h.revele;
  const carton = interpolate(t, [at(8) - 0.12, at(8) + 0.1, at(9) - 0.25, at(9) - 0.1], [0, 1, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ fontFamily, color: "#fff", backgroundColor: INK }}>
      {h.prises.map((p, k) => {
        const fin = h.prises[k + 1]?.t ?? total, duree = fin - p.t;
        return (
          <Sequence key={k} from={f(p.t)} durationInFrames={Math.max(1, f(fin) - f(p.t))}>
            <Vue src={p.src} de={p.de} v={p.a ? Math.min(2.6, Math.max(0.4, (p.a - p.de) / duree)) : 1} duree={duree} zoom={p.zoom} />
          </Sequence>
        );
      })}
      {/* avant, après : les deux moitiés */}
      <Sequence from={f(h.moitie)} durationInFrames={f(h.question) - f(h.moitie)} layout="none">
        <AbsoluteFill style={{ backgroundColor: INK }} />
        <Moitie haut src={V1} de={31.5} titre="Avant" />
      </Sequence>
      <Sequence from={f(h.apres)} durationInFrames={f(h.question) - f(h.apres)} layout="none">
        <Moitie haut={false} src={V2} de={13.9} titre="Après" vif />
      </Sequence>
      {/* de quoi lire le haut et le bas */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 420, background: "linear-gradient(to bottom, rgba(7,11,22,0.7), rgba(7,11,22,0))" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 900, background: "linear-gradient(to top, rgba(7,11,22,0.55) 0%, rgba(7,11,22,0.5) 45%, rgba(7,11,22,0) 100%)" }} />
      {/* « Épisode 2 » : le noir, puis la révélation */}
      <AbsoluteFill style={{ backgroundColor: INK, opacity: carton * 0.82 }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 700, textAlign: "center", fontWeight: 900, fontSize: 170, letterSpacing: -6, opacity: carton, scale: interpolate(t, [at(8) - 0.12, at(9) - 0.1], [0.9, 1.08], clamp) }}>
        <span style={{ color: AMBER }}>Épisode 2</span>
      </div>
      {/* où on en est */}
      {t < h.moitie || t >= h.question ? (
        <div style={{ position: "absolute", left: 0, right: 0, top: 170, display: "flex", justifyContent: "center" }}>
          <div style={{ background: apresVu ? AMBER : "rgba(7,11,22,0.78)", border: `3px solid ${AMBER}`, color: apresVu ? "#111827" : "#fff", fontWeight: 900, fontSize: 46, padding: "16px 40px", borderRadius: 999, letterSpacing: -0.5, whiteSpace: "nowrap", scale: interpolate(t - (apresVu ? h.revele : 0), [0, 0.3], [1.5, 1], { ...clamp, easing: OUT }) }}>{apresVu ? "Après · la suite des travaux" : "Avant · le chantier démarre"}</div>
        </div>
      ) : null}
      {/* sa vraie voix : ses mots, dans des cases */}
      <Sequence from={f(h.reel)} durationInFrames={f(at(5) - 0.08) - f(h.reel)} layout="none">
        <div style={{ position: "absolute", left: 0, right: 0, top: 1120, display: "flex", justifyContent: "center" }}>
          <Cases lignes={[{ t: "« Donc là, tu vois," }, { t: "je suis en train" }, { t: "de tout enlever. »", vif: true }]} size={86} age={(frame - f(h.reel)) / fps} />
        </div>
      </Sequence>
      {/* la fin : la flèche vers les commentaires, puis l'abonnement */}
      <Sequence from={f(at(16) - 0.08)} durationInFrames={f(at(17) - 0.08) - f(at(16) - 0.08)} layout="none">
        <div style={{ position: "absolute", left: 0, right: 0, top: 820 + 26 * Math.sin(t * 9), display: "flex", justifyContent: "center" }}>
          <div style={{ width: 130, height: 130, borderRight: `34px solid ${AMBER}`, borderBottom: `34px solid ${AMBER}`, borderRadius: 14, rotate: "45deg", boxSizing: "border-box", filter: "drop-shadow(0 12px 24px rgba(0,0,0,0.6))" }} />
        </div>
      </Sequence>
      <Sequence from={f(h.merci)} layout="none">
        <div style={{ position: "absolute", left: 0, right: 0, top: 620, display: "flex", justifyContent: "center" }}>
          <Cases lignes={[{ t: "Épisode 3 :" }, { t: "la fenêtre de toit", vif: true }, { t: "Abonne-toi" }]} size={96} age={(frame - f(h.merci)) / fps - 0.05} />
        </div>
      </Sequence>
      <Sous pages={lu.pages.map((q) => (q.s < h.reel && q.e > h.reel - 0.1 ? { ...q, e: h.reel - 0.1 } : q))} top={1290} height={230} size={92} />
      <Audio src={staticFile("voix/chantier.mp3")} />
      <Audio src={staticFile("sons/rythme-chantier.mp3")} volume={(fr) => { const s = fr / fps; return 0.42 * interpolate(s, [h.reel - 0.15, h.reel, h.reel + 1.35, h.reel + 1.6], [1, 0.45, 0.45, 1], clamp) * interpolate(s, [total - 1, total], [1, 0], clamp); }} />
      <Sequence from={f(h.reel)} layout="none"><Audio src={staticFile("perso/voix-1.wav")} volume={1} /></Sequence>
      {h.sons.map((x, k) => (
        <Sequence key={k} from={Math.max(0, f(x.t))} layout="none"><Audio src={staticFile(`sons/${x.f}.wav`)} volume={x.v} /></Sequence>
      ))}
    </AbsoluteFill>
  );
};
