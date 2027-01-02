// La présentation montée serrée (une minute) : le même récit en large (1920 x 1080) et en haut (1080 x 1920).
// Un plan toutes les deux ou trois secondes, le village plein écran dès la première image, le téléphone seulement pour les gestes.
// Les phrases 12 et 13 (l'engagement) laissent la place à une séquence filmée par le propriétaire.
import React from "react";
import { AbsoluteFill, Easing, interpolate, Sequence, staticFile, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import { AMBER, clamp, fontFamily, INK, OUT, Phone, Pop, useTime } from "./Ad";
import { lieu, Sous, tout, World, type Cam, type Etat, type Rond } from "./Monde";
import { lire, type Recit } from "./recit";
import type { Ring, Shot } from "./videos";
import zv from "./zones-village.json";
import voix from "./voix/dynamique.json";

export const RECIT_DYN: Recit = voix;
export const FIN_DYN = 3.6;   // secondes gardées sur le dernier carton
const Z: Record<string, Ring> = zv;
const centre = (n: string) => ({ x: Z[n].x + Z[n].w / 2, y: Z[n].y + Z[n].h / 2 });
const BACK = Easing.bezier(0.34, 1.56, 0.64, 1);
const SITE = "site:p-1";
const COUPE = 0.1;   // un changement de plan franc
// cadre un bâtiment avec son étiquette (elle est juste dessous)
const sur = (t: number, k: string, marge = 1.3, d?: number): Cam => { const b = lieu(k), h = b[3] + 24; return { t, x: b[0] + b[2] / 2, y: b[1] + h / 2, w: b[2] * marge, h: h * marge, d }; };

type Son = { t: number; f: "pop" | "whoosh" | "tick" | "ding"; v: number };
type Chapitre = { t: number; titre: string };

const Fond: React.FC = () => {
  const t = useTime();
  const { width, height } = useVideoConfig();
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <div style={{ position: "absolute", width: 1300, height: 1300, borderRadius: "50%", left: width - 870 + Math.sin(t * 0.9) * 90, top: -560 + Math.cos(t * 0.7) * 60, background: "radial-gradient(circle, rgba(245,158,11,0.3), rgba(245,158,11,0) 65%)" }} />
      <div style={{ position: "absolute", width: 1400, height: 1400, borderRadius: "50%", left: -700 + Math.cos(t * 0.8) * 80, top: height - 700 + Math.sin(t * 0.9) * 70, background: "radial-gradient(circle, rgba(56,189,248,0.18), rgba(56,189,248,0) 65%)" }} />
    </AbsoluteFill>
  );
};
// Un moment sur fond sombre : entre d'un coup, sort d'un coup
const Moment: React.FC<{ from: number; to: number; children: React.ReactNode }> = ({ from, to, children }) => {
  const t = useTime();
  if (t < from || t >= to) return null;
  return <AbsoluteFill style={{ scale: interpolate(t, [from, from + 0.35], [1.08, 1], { ...clamp, easing: OUT }) }}>{children}</AbsoluteFill>;
};
// Un texte qui claque à son instant
const Claque: React.FC<{ at: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ at, style, children }) => {
  const t = useTime();
  return <div style={{ ...style, opacity: interpolate(t, [at, at + 0.08], [0, 1], clamp), translate: `0px ${interpolate(t, [at, at + 0.35], [60, 0], { ...clamp, easing: OUT })}px`, scale: interpolate(t, [at, at + 0.3], [0.9, 1], { ...clamp, easing: BACK }) }}>{children}</div>;
};
const Logo: React.FC<{ size: number }> = ({ size }) => <div style={{ width: size, height: size, flex: "none", borderRadius: size * 0.24, background: "linear-gradient(135deg, #fbbf24, #f59e0b)", color: "#111827", fontWeight: 900, fontSize: size * 0.5, letterSpacing: -size * 0.02, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 30px 90px rgba(245,158,11,0.45)" }}>GC</div>;
const Coche: React.FC<{ size: number }> = ({ size }) => (
  <div style={{ width: size, height: size, borderRadius: "50%", background: "#10b981", position: "relative", flex: "none" }}>
    <div style={{ position: "absolute", left: size * 0.35, top: size * 0.2, width: size * 0.27, height: size * 0.47, borderRight: `${size * 0.13}px solid #fff`, borderBottom: `${size * 0.13}px solid #fff`, rotate: "45deg", boxSizing: "border-box" }} />
  </div>
);
// Le nom de la partie, qui claque en haut de l'écran
const Pastille: React.FC<{ chapitres: Chapitre[]; to: number; haut: boolean }> = ({ chapitres, to, haut }) => {
  const t = useTime();
  if (t < chapitres[0].t || t >= to) return null;
  let k = 0;
  while (k + 1 < chapitres.length && chapitres[k + 1].t <= t) k++;
  const age = t - chapitres[k].t;
  return (
    <div style={haut ? { position: "absolute", left: 0, right: 0, top: 124, display: "flex", justifyContent: "center" } : { position: "absolute", left: 64, top: 44 }}>
      <div style={{ background: AMBER, color: "#111827", fontWeight: 900, fontSize: haut ? 56 : 62, padding: haut ? "18px 44px" : "16px 44px", borderRadius: 999, letterSpacing: -1, whiteSpace: "nowrap", boxShadow: "0 16px 44px rgba(0,0,0,0.4)", opacity: interpolate(age, [0, 0.06], [0, 1], clamp), scale: interpolate(age, [0, 0.28], [1.5, 1], { ...clamp, easing: OUT }), rotate: `${interpolate(age, [0, 0.28], [-5, 0], { ...clamp, easing: OUT })}deg`, transformOrigin: haut ? "50% 50%" : "0% 50%" }}>{chapitres[k].titre}</div>
    </div>
  );
};
// Un papier (« SMS », « Carnet ») qui se pose, se fait rayer, puis tombe
const Raye: React.FC<{ at: number; raye: number; tombe: number; x: number; y: number; rot: number; size: number; children: React.ReactNode }> = ({ at, raye, tombe, x, y, rot, size, children }) => {
  const t = useTime();
  if (t < at || t > tombe + 0.5) return null;
  const chute = interpolate(t, [tombe, tombe + 0.45], [0, 1], { ...clamp, easing: Easing.in(Easing.quad) });
  return (
    <div style={{ position: "absolute", left: x, top: y + chute * 900, rotate: `${rot + chute * 24}deg`, opacity: interpolate(t, [at, at + 0.06, tombe + 0.3, tombe + 0.45], [0, 1, 1, 0], clamp), scale: interpolate(t, [at, at + 0.26], [0.4, 1], { ...clamp, easing: BACK }) }}>
      <div style={{ position: "relative", background: "#fde68a", color: "#1f2937", fontWeight: 900, fontSize: size, padding: `${size * 0.26}px ${size * 0.5}px`, borderRadius: 14, whiteSpace: "nowrap", boxShadow: "0 26px 60px rgba(0,0,0,0.5)" }}>
        {children}
        <div style={{ position: "absolute", left: "6%", top: "50%", height: size * 0.14, marginTop: -size * 0.07, borderRadius: 99, background: "#dc2626", width: `${interpolate(t, [raye, raye + 0.16], [0, 88], { ...clamp, easing: OUT })}%`, rotate: "-4deg", transformOrigin: "0 50%" }} />
      </div>
    </div>
  );
};

export const Dynamique: React.FC = () => {
  const { fps, width, height } = useVideoConfig();
  const haut = height > width;
  const t = useTime();
  const lu = React.useMemo(() => lire(RECIT_DYN), []);
  const { at } = lu;
  const total = lu.duration + FIN_DYN;
  const h = React.useMemo(() => {
    const deb = (s: number) => at(s) - 0.12;
    const eng = deb(12), suite = at(13) - 0.15, cta = at(14) - 0.3;
    const vue = (t0: number, yLarge: number, d?: number): Cam => tout(t0, haut ? 250 : yLarge, d);   // en large, on ne voit qu'une bande du village : on dit laquelle
    const mot2: [string, string, string, number][] = [["planning", "planning", "Le planning", 1.3], ["équipe", "team", "L'équipe", 1.35], ["dépôt", "materials", "Le dépôt", 1.2], ["atelier", "tools", "L'atelier", 1.25], ["sous-traitants", "contractors", "Les sous-traitants", 1.5], ["tickets", "accounting", "Les tickets", 1.3]];
    const fin2 = at(2, "tout") - 0.1;
    const cams: Cam[] = [
      sur(-1, SITE, 1.12), vue(deb(1), 112, 0.28),
      ...mot2.map(([m, k, , marge]) => sur(at(2, m) - 0.08, k, marge, COUPE)),
      vue(fin2, 112, 0.3), vue(deb(3), 300, 2.4),
      sur(deb(4), "planning", 1.3, COUPE),
      sur(deb(5), SITE, 1.12, COUPE), { t: at(6, "Il") - 0.1, x: 100, y: 598, w: 200, h: 120, d: 0.35 },
      sur(deb(7), "materials", 1.2, COUPE), sur(at(7, "L'atelier") - 0.1, "tools", 1.25, 0.3),
      sur(deb(8), "contractors", 1.5, COUPE), sur(deb(9), "accounting", 1.3, COUPE), vue(deb(10), 112, COUPE),
      sur(deb(11), "rewards", 1.5, COUPE), vue(at(11, "village") - 0.2, 330, 0.5),
    ];
    const etages = ["étape", "finie", "c'est", "étage", "plus"].map((m) => at(5, m));
    const pas = (at(9, "Une") - 0.15 - at(9)) / 4;
    const etats: Etat[] = [
      { t: -1, k: "e3" }, { t: at(2, "planning") - 0.08, k: "e1" }, ...etages.map((t0, i) => ({ t: t0, k: "e" + (i + 2) })), { t: at(6, "Il") - 0.1, k: "livre" },
      { t: deb(7), k: "e1" }, { t: deb(9), k: "t1" }, ...["t2", "t3", "e1", "ticket"].map((k, i) => ({ t: at(9) + pas * (i + 1), k })), { t: deb(10), k: "e1" },
    ];
    const ronds: Rond[] = [
      ...mot2.map(([m, k], i) => ({ t: at(2, m) - 0.05, to: i + 1 < mot2.length ? at(2, mot2[i + 1][0]) - 0.1 : fin2, lieu: k })),
      { t: at(5) + 0.1, to: etages[0] - 0.05, lieu: SITE }, ...etages.map((t0) => ({ t: t0, to: t0 + 0.4, lieu: SITE })),
      { t: at(6, "maison") - 0.15, to: deb(7), lieu: [100, 560, 30, 44], texte: "Livré" },
      { t: at(7) + 0.05, to: at(7, "L'atelier") - 0.12, lieu: "materials" }, { t: at(7, "L'atelier") + 0.15, to: deb(8), lieu: "tools" },
      { t: at(9), to: at(9, "Une") - 0.12, lieu: "accounting" },
      { t: at(11) + 0.1, to: at(11, "village") - 0.2, lieu: "rewards" },
    ];
    // le téléphone : en haut, on vise le détail ; en large, on voit tout l'écran
    const p = (fy: number, zoom = 1, fx = 0.5) => (haut ? { fx, fy, zoom } : { fy: 0.2, zoom: 1 });
    const tels: { shots: Shot[]; end: number }[] = [
      { end: deb(5), shots: [{ t: at(4) + 0.3, img: "v-planning", label: "", ...p(0.26) }, { t: at(4, "chacun") - 0.05, img: "v-compagnon", label: "", ...p(0.6) }] },
      { end: deb(9), shots: [{ t: at(8, "simple") - 0.15, img: "v-lien", label: "", ...p(centre("lien-envoi").y), ring: Z["lien-envoi"] }, { t: at(8, "Pas") - 0.08, img: "i-page", label: "", ...p(0.2) }, { t: at(8, "Jamais") - 0.08, img: "i-page", label: "", ...p(0.21, 1.12) }] },
      { end: deb(11), shots: [
        { t: at(9, "Une") - 0.15, img: "v-ticket", label: "", ...p(0.42) }, { t: at(9, "PDF") - 0.1, img: "v-compta-pdf", label: "", ...p(0.62) },
        { t: deb(10), img: "v-accueil", label: "", ...p(0.78), ring: Z.geste }, { t: at(10, "touches") + 0.12, img: "v-accueil-apres", cont: true, tap: centre("geste"), label: "", ...p(0.74) }] },
    ];
    const chapitres: Chapitre[] = [
      { t: deb(4), titre: "Le planning" }, { t: deb(5), titre: "Le chantier" }, { t: deb(7), titre: "Le dépôt et l'atelier" }, { t: deb(8), titre: "Les sous-traitants" },
      { t: deb(9), titre: "La comptabilité" }, { t: deb(10), titre: "Chaque matin" }, { t: deb(11), titre: "Les trophées" },
    ];
    const coups = [deb(1), ...cams.filter((c) => c.d === COUPE).map((c) => c.t), at(6, "Il") - 0.1, eng, suite, cta];   // les changements de plan : un éclair, un coup de zoom
    const sons: Son[] = [
      { t: 0, f: "whoosh", v: 0.5 }, { t: deb(1), f: "whoosh", v: 0.6 }, ...mot2.map(([m]) => ({ t: at(2, m) - 0.05, f: "pop" as const, v: 0.3 })), { t: fin2, f: "whoosh", v: 0.5 },
      { t: at(3, "SMS"), f: "pop", v: 0.3 }, { t: at(3, "carnet"), f: "pop", v: 0.3 },
      ...chapitres.map((c) => ({ t: c.t, f: "tick" as const, v: 0.4 })), ...etages.map((t0) => ({ t: t0, f: "ding" as const, v: 0.2 })), { t: at(6, "Il") - 0.1, f: "whoosh", v: 0.5 }, { t: at(6, "maison") - 0.15, f: "ding", v: 0.3 },
      ...tels.flatMap((g) => [{ t: g.shots[0].t - 0.05, f: "whoosh" as const, v: 0.55 }, ...g.shots.slice(1).filter((s, k) => s.img !== g.shots[k].img).map((s) => ({ t: s.t, f: "tick" as const, v: 0.4 }))]),
      ...[1, 2, 3, 4].map((i) => ({ t: at(9) + pas * i, f: "pop" as const, v: 0.22 })),
      { t: eng, f: "whoosh", v: 0.6 }, { t: suite, f: "whoosh", v: 0.5 }, { t: cta, f: "whoosh", v: 0.65 }, { t: cta + 0.14, f: "ding", v: 0.4 },
    ];
    return { deb, eng, suite, cta, cams, etats, ronds, tels, chapitres, coups, sons, etages };
  }, [at, haut]);
  const { deb, eng, suite, cta } = h;

  const tel = h.tels.some((g) => t >= g.shots[0].t - 0.05 && t < g.end);   // le téléphone est là
  const telOp = Math.max(0, ...h.tels.map((g) => interpolate(t, [g.shots[0].t - 0.05, g.shots[0].t + 0.2, g.end, g.end + 0.2], [0, 1, 1, 0], clamp)));
  const coup = Math.max(-9, ...h.coups.filter((c) => c <= t));
  const sombre = interpolate(t, [deb(3), deb(3) + 0.2, deb(4) - 0.15, deb(4)], [0, 0.55, 0.55, 0], clamp);
  const boite = haut ? { left: 0, top: 0, width, height, fy: 0.36, vue: 0.44 } : { left: 0, top: 0, width, height, fy: 0.46, vue: 0.64, fx: tel ? 0.345 : 0.5 };
  const U = haut ? 1 : 1.12;   // l'échelle des textes des cartons
  const H1: React.CSSProperties = { fontWeight: 900, fontSize: haut ? 100 : 124, lineHeight: 1.02, letterSpacing: -5 * U, textAlign: haut ? "center" : "left" };
  const zone: React.CSSProperties = haut ? { position: "absolute", left: 70, right: 70, top: 250, display: "flex", flexDirection: "column", alignItems: "center" } : { position: "absolute", left: 130, right: 130, top: 110, display: "flex", flexDirection: "column", alignItems: "flex-start" };

  return (
    <AbsoluteFill style={{ fontFamily, color: "#fff", backgroundColor: INK }}>
      {/* Le village, plein écran : chaque changement de plan donne un petit coup de zoom */}
      <AbsoluteFill style={{ scale: interpolate(t - coup, [0, 0.3], [1.06, 1], { ...clamp, easing: OUT }) }}>
        <World from={-1} to={eng} cams={h.cams} etats={h.etats} ronds={h.ronds} boite={boite} elan={0.1}
          cache={[{ to: deb(1), lieux: ["projects", "messages", "todos"] }, { from: deb(5), to: at(6, "Il") - 0.1, lieux: ["projects", "messages", "todos"] }, { from: deb(8), to: deb(9), lieux: ["planning"] }, { from: deb(11), to: at(11, "village") - 0.2, lieux: ["tools", "team"] }]} />
      </AbsoluteFill>
      {t < eng + 0.3 ? (
        <>
          <AbsoluteFill style={{ backgroundColor: INK, opacity: sombre }} />
          {haut ? <div style={{ position: "absolute", left: 0, right: 0, top: 1130, bottom: 0, background: "linear-gradient(to bottom, rgba(7,11,22,0) 0%, rgba(7,11,22,0.55) 38%, rgba(7,11,22,0.9) 100%)" }} />
            : <div style={{ position: "absolute", left: 0, right: 0, top: 760, bottom: 0, background: "linear-gradient(to bottom, rgba(7,11,22,0) 0%, rgba(7,11,22,0.62) 45%, rgba(7,11,22,0.92) 100%)" }} />}
          {haut ? null
            : <div style={{ position: "absolute", left: 1000, right: 0, top: 0, bottom: 0, opacity: telOp, background: "linear-gradient(to right, rgba(7,11,22,0) 0%, rgba(7,11,22,0.9) 34%, rgba(7,11,22,0.96) 100%)" }} />}
        </>
      ) : null}

      {/* « Fini les SMS, fini le carnet » */}
      <Raye at={at(3, "SMS") - 0.05} raye={at(3, "SMS") + 0.28} tombe={deb(4) - 0.35} x={haut ? 150 : 430} y={haut ? 520 : 250} rot={-5} size={haut ? 150 : 170}>Les SMS</Raye>
      <Raye at={at(3, "carnet") - 0.05} raye={at(3, "carnet") + 0.3} tombe={deb(4) - 0.25} x={haut ? 330 : 900} y={haut ? 800 : 470} rot={4} size={haut ? 150 : 170}>Le carnet</Raye>

      {/* Le téléphone : seulement pour montrer un geste */}
      {h.tels.map((g, k) => (haut ? <Phone key={k} shots={g.shots} end={g.end} /> : (
        <div key={k} style={{ position: "absolute", left: 1236, top: -112, width: 1080, height: 1920, scale: "0.6", transformOrigin: "0 0" }}><Phone shots={g.shots} end={g.end} /></div>
      )))}
      {haut && t < eng + 0.3 ? <div style={{ position: "absolute", left: 0, right: 0, top: 1090, bottom: 0, opacity: telOp, background: `linear-gradient(to bottom, rgba(7,11,22,0) 0%, ${INK} 20%, ${INK} 100%)` }} /> : null}
      <Pastille chapitres={h.chapitres} to={eng} haut={haut} />

      {/* L'engagement : c'est ici que vient la séquence filmée */}
      {t >= eng ? <Fond /> : null}
      <Moment from={eng} to={suite}>
        <div style={zone}>
          <Claque at={eng + 0.02} style={{ display: "flex", alignItems: "center", gap: 30 * U }}><Logo size={120 * U} /><div style={{ fontWeight: 900, fontSize: 96 * U, letterSpacing: -4 * U }}>GestChantier</div></Claque>
          <Claque at={at(12, "construis") - 0.12} style={{ ...H1, marginTop: 50 * U }}>Fait à Montpellier,</Claque>
          <Claque at={at(12, "avec") - 0.1} style={{ ...H1, color: AMBER }}>avec les retours<br />des artisans.</Claque>
        </div>
        <Pop at={at(12, "retours") - 0.05} style={haut ? { left: 110, top: 900 } : { left: 1160, top: 400 }}>
          <div style={{ background: "#fff", color: "#0f172a", fontWeight: 900, fontSize: 58, padding: "28px 44px", borderRadius: "44px 44px 44px 8px", whiteSpace: "nowrap", boxShadow: "0 20px 50px rgba(0,0,0,0.45)" }}>« Il me manque ça… »</div>
        </Pop>
        <Pop at={at(12, "artisans")} style={haut ? { left: 470, top: 1050 } : { left: 1370, top: 560 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 22, background: "rgba(16,185,129,0.18)", border: "3px solid #10b981", fontWeight: 900, fontSize: 56, padding: "20px 40px 20px 24px", borderRadius: 999, whiteSpace: "nowrap" }}><Coche size={70} />C'est ajouté</div>
        </Pop>
      </Moment>
      <Moment from={suite} to={cta}>
        <div style={zone}>
          <Claque at={suite} style={{ color: AMBER, fontWeight: 900, fontSize: 44 * U, letterSpacing: 6, textTransform: "uppercase" }}>La suite</Claque>
          <Claque at={suite + 0.04} style={{ ...H1, marginTop: 20 * U }}>Ce n'est qu'un début.</Claque>
          <div style={{ display: "flex", flexDirection: haut ? "column" : "row", alignItems: haut ? "center" : "flex-start", gap: haut ? 26 : 22, marginTop: 70 * U }}>
            {["Ton village à tes couleurs", "Ton portfolio", "Ton site internet"].map((texte, k) => (
              <Claque key={texte} at={suite + 0.4 + k * 0.22}>
                <div style={{ display: "flex", alignItems: "center", gap: 20 * U, background: "rgba(255,255,255,0.08)", border: "2px solid rgba(255,255,255,0.18)", borderRadius: 999, padding: haut ? "20px 40px 20px 22px" : "18px 34px 18px 18px", fontWeight: 900, fontSize: haut ? 52 : 40, letterSpacing: -1, whiteSpace: "nowrap" }}>
                  <div style={{ background: AMBER, color: "#111827", fontSize: haut ? 30 : 23, padding: "8px 18px", borderRadius: 999, letterSpacing: 1, textTransform: "uppercase" }}>Bientôt</div>{texte}
                </div>
              </Claque>
            ))}
          </div>
        </div>
      </Moment>

      {/* L'invitation */}
      <Moment from={cta} to={total + 1}>
        <AbsoluteFill style={{ alignItems: "center", paddingTop: haut ? 300 : 150 }}>
          <Claque at={cta} style={{ display: "flex", flexDirection: haut ? "column" : "row", alignItems: "center", gap: haut ? 40 : 44 }}><Logo size={haut ? 250 : 160} /><div style={{ fontWeight: 900, fontSize: haut ? 124 : 140, letterSpacing: -6 }}>GestChantier</div></Claque>
          <Claque at={cta + 0.18} style={{ marginTop: haut ? 70 : 56 }}>
            <div style={{ background: AMBER, color: "#111827", fontWeight: 900, fontSize: haut ? 68 : 80, padding: haut ? "34px 64px" : "30px 76px", borderRadius: 999, boxShadow: "0 24px 70px rgba(245,158,11,0.45)", scale: 1 + 0.03 * Math.sin((t - cta) * 7) }}>Essaie-le gratuitement</div>
          </Claque>
          <Claque at={cta + 0.34} style={{ marginTop: haut ? 48 : 40, fontWeight: 900, fontSize: haut ? 60 : 72, letterSpacing: -2 }}>{haut ? "Lien en bio" : "gestchantier.babtech.fr"}</Claque>
          <Claque at={at(14, "dis-moi") - 0.1} style={{ marginTop: haut ? 30 : 20, color: "#cbd5e1", fontWeight: 700, fontSize: haut ? 50 : 52 }}>Et dis-moi ce qui te manque.</Claque>
          <Claque at={at(14, "dis-moi") + 0.5} style={{ marginTop: haut ? 90 : 64, color: AMBER, fontWeight: 900, fontSize: haut ? 58 : 62, letterSpacing: -1 }}>Ton entreprise devient un village.</Claque>
        </AbsoluteFill>
      </Moment>

      {/* L'éclair de chaque changement de plan */}
      <AbsoluteFill style={{ backgroundColor: "#fff", opacity: interpolate(t - coup, [0, 0.16], [0.3, 0], clamp), pointerEvents: "none" }} />

      {haut ? <Sous pages={lu.pages.filter((q) => q.s < cta)} top={1290} height={230} size={92} />
        : <Sous pages={lu.pages.filter((q) => q.s < cta)} top={868} height={180} size={96} marge={tel ? 70 : 200} droite={tel ? 690 : 200} />}
      {/* en large : où on en est */}
      {haut ? null : <div style={{ position: "absolute", left: 0, bottom: 0, height: 10, width: `${(100 * t) / total}%`, background: AMBER }} />}

      <Audio src={staticFile("voix/dynamique.mp3")} />
      <Audio src={staticFile("sons/rythme.mp3")} volume={(f) => 0.42 * interpolate(f / fps, [0, 0.3], [0.5, 1], clamp)} />
      {h.sons.map((e, k) => (
        <Sequence key={k} from={Math.max(0, Math.round(e.t * fps))} layout="none">
          <Audio src={staticFile(`sons/${e.f}.wav`)} volume={e.v} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
