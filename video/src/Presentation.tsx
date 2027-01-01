// La présentation de deux minutes (1920 x 1080) : le problème, le village bâtiment par bâtiment, puis l'engagement.
import React from "react";
import { AbsoluteFill, Easing, interpolate, Sequence, staticFile, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import { AMBER, clamp, fontFamily, INK, OUT, Phone, Pop, useTime } from "./Ad";
import { Sous, tout, vers, World, type Cam, type Etat } from "./Monde";
import { lire, type Recit } from "./recit";
import type { Ring, Shot } from "./videos";
import zv from "./zones-village.json";
import voix from "./voix/presentation.json";

export const RECIT: Recit = voix;
export const FIN = 4;   // secondes gardées sur le dernier carton
const Z: Record<string, Ring> = zv;
const centre = (n: string) => ({ x: Z[n].x + Z[n].w / 2, y: Z[n].y + Z[n].h / 2 });
const BACK = Easing.bezier(0.34, 1.56, 0.64, 1);

// Un moment de la vidéo : apparaît, reste, s'efface
const Moment: React.FC<{ from: number; to: number; children: React.ReactNode }> = ({ from, to, children }) => {
  const t = useTime();
  if (t < from - 0.02 || t > to + 0.3) return null;
  return <AbsoluteFill style={{ opacity: interpolate(t, [from, from + 0.3, to, to + 0.3], [0, 1, 1, 0], clamp), translate: `0px ${interpolate(t, [from, from + 0.5], [30, 0], { ...clamp, easing: OUT })}px` }}>{children}</AbsoluteFill>;
};
// Un texte qui monte à son instant
const Monte: React.FC<{ at: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ at, style, children }) => {
  const t = useTime();
  return <div style={{ ...style, opacity: interpolate(t, [at, at + 0.25], [0, 1], clamp), translate: `0px ${interpolate(t, [at, at + 0.5], [44, 0], { ...clamp, easing: OUT })}px` }}>{children}</div>;
};
// Comme Pop, mais dans le fil du texte
const Surgit: React.FC<{ at: number; children: React.ReactNode }> = ({ at, children }) => {
  const t = useTime();
  return <div style={{ opacity: interpolate(t, [at, at + 0.08], [0, 1], clamp), scale: interpolate(t, [at, at + 0.28], [0.4, 1], { ...clamp, easing: BACK }) }}>{children}</div>;
};
const Fond: React.FC = () => {
  const t = useTime();
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <div style={{ position: "absolute", width: 1300, height: 1300, borderRadius: "50%", left: 1050 + Math.sin(t * 0.3) * 70, top: -560 + Math.cos(t * 0.25) * 50, background: "radial-gradient(circle, rgba(245,158,11,0.26), rgba(245,158,11,0) 65%)" }} />
      <div style={{ position: "absolute", width: 1400, height: 1400, borderRadius: "50%", left: -700 + Math.cos(t * 0.28) * 60, top: 380 + Math.sin(t * 0.3) * 60, background: "radial-gradient(circle, rgba(56,189,248,0.16), rgba(56,189,248,0) 65%)" }} />
    </AbsoluteFill>
  );
};
const Petit: React.FC<{ children: React.ReactNode }> = ({ children }) => <div style={{ color: AMBER, fontWeight: 900, fontSize: 38, letterSpacing: 5, textTransform: "uppercase" }}>{children}</div>;
const Coche: React.FC<{ size?: number }> = ({ size = 76 }) => (
  <div style={{ width: size, height: size, borderRadius: "50%", background: "#10b981", position: "relative", flex: "none" }}>
    <div style={{ position: "absolute", left: size * 0.35, top: size * 0.2, width: size * 0.27, height: size * 0.47, borderRight: `${size * 0.13}px solid #fff`, borderBottom: `${size * 0.13}px solid #fff`, rotate: "45deg", boxSizing: "border-box" }} />
  </div>
);
const Logo: React.FC<{ size: number }> = ({ size }) => <div style={{ width: size, height: size, borderRadius: size * 0.24, background: "linear-gradient(135deg, #fbbf24, #f59e0b)", color: "#111827", fontWeight: 900, fontSize: size * 0.5, letterSpacing: -size * 0.02, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 30px 90px rgba(245,158,11,0.45)" }}>GC</div>;

type Chapitre = { t: number; titre: string };
const Titre: React.FC<{ chapitres: Chapitre[]; to: number }> = ({ chapitres, to }) => {
  const t = useTime();
  if (t < chapitres[0].t || t > to) return null;
  let k = 0;
  while (k + 1 < chapitres.length && chapitres[k + 1].t <= t) k++;
  const age = t - chapitres[k].t;
  return (
    <div style={{ position: "absolute", left: 70, top: 32 }}>
      <div style={{ background: AMBER, color: "#111827", fontWeight: 900, fontSize: 50, padding: "12px 36px", borderRadius: 999, letterSpacing: -0.5, boxShadow: "0 14px 40px rgba(0,0,0,0.35)", opacity: interpolate(age, [0, 0.12], [0, 1], clamp), scale: interpolate(age, [0, 0.3], [0.75, 1], { ...clamp, easing: BACK }), transformOrigin: "0% 50%" }}>{chapitres[k].titre}</div>
    </div>
  );
};

export const Presentation: React.FC = () => {
  const { fps } = useVideoConfig();
  const lu = React.useMemo(() => lire(RECIT, 52, 12), []);
  const deux = React.useMemo(() => lire(RECIT, 76, 16), []);   // sous le village : deux lignes
  const { at } = lu;
  const logo = at(3) - 0.35, v = at(4) - 0.35, eng = at(14) - 0.45, fin = at(19) - 0.45, total = lu.duration + FIN;
  const deb = (s: number) => at(s) - 0.3;
  const plein = { fy: 0.2, zoom: 1 };   // l'écran entier dans le téléphone
  const shots: Shot[] = [
    { t: v, img: "v-village", label: "", ...plein },
    { t: deb(5), img: "v-planning", label: "", ...plein },
    { t: deb(6), img: "v-chantier", label: "", ...plein }, { t: at(6, "Une") - 0.1, img: "v-rue", label: "", ...plein },
    { t: deb(7), img: "v-depot", label: "", ...plein }, { t: at(7, "réparer") - 0.9, img: "v-atelier", label: "", ...plein },
    { t: deb(8), img: "v-lien", label: "", ...plein }, { t: at(8, "Ils") - 0.1, img: "i-page", label: "", ...plein },
    { t: deb(9), img: "v-ticket", label: "", ...plein }, { t: at(9, "PDF") - 0.1, img: "v-compta-pdf", label: "", ...plein },
    { t: deb(10), img: "v-compagnon", label: "", ...plein },
    { t: deb(11), img: "v-accueil", label: "", ...plein, ring: Z.geste }, { t: at(11, "touches"), img: "v-accueil-apres", cont: true, tap: centre("geste"), label: "", ...plein },
    { t: deb(12), img: "v-trophees", label: "", ...plein },
    { t: deb(13), img: "v-village", label: "", ...plein },
  ];
  const chapitres: Chapitre[] = [
    { t: v + 0.3, titre: "Ton entreprise devient un village" }, { t: deb(5), titre: "Le planning" }, { t: deb(6), titre: "Les chantiers" }, { t: deb(7), titre: "Le dépôt et l'atelier" },
    { t: deb(8), titre: "Les sous-traitants" }, { t: deb(9), titre: "La comptabilité" }, { t: deb(10), titre: "Les compagnons" }, { t: deb(11), titre: "Chaque matin : ce qu'il y a à régler" },
    { t: deb(12), titre: "Les trophées de l'équipe" }, { t: deb(13), titre: "Sur le téléphone que tu as déjà" },
  ];
  const cams: Cam[] = [
    tout(v, 150), tout(v + 0.8, 500, at(5) - v - 1.6),
    vers(deb(5), "planning", 2.3, 0.8),
    { t: deb(6), x: 262, y: 193, w: 250, d: 0.8 }, { t: at(6, "devient") - 0.3, x: 100, y: 585, w: 240, d: 0.9 },
    vers(deb(7), "materials", 1.8, 0.8), vers(at(7, "réparer") - 0.9, "tools", 1.9, 0.6),
    vers(deb(8), "contractors", 2.7, 0.8), vers(deb(9), "accounting", 2.3, 0.8), vers(deb(10), "team", 2.6, 0.8),
    tout(deb(11), 160, 0.9), vers(deb(12), "rewards", 2.8, 0.8), tout(deb(13), 330, 1),
  ];
  const pas = (at(9, "photo") - at(9, "tu")) / 3;
  const etats: Etat[] = [
    { t: v, k: "e1" }, ...["étape", "finie", "immeuble", "prend", "étage"].map((m, i) => ({ t: at(6, m), k: "e" + (i + 2) })), { t: at(6, "livré"), k: "livre" },
    { t: deb(9) + 0.2, k: "t1" }, ...["t2", "t3", "e1", "ticket"].map((k, i) => ({ t: at(9, "tu") + pas * i, k })), { t: deb(10) + 0.3, k: "e1" },
  ];
  const sons = [...chapitres.slice(1).map((c) => ({ t: c.t, f: "tick", v: 0.28 })), ...etats.slice(1, 7).map((e) => ({ t: e.t, f: "pop", v: 0.16 })), { t: logo, f: "whoosh", v: 0.5 }, { t: v, f: "whoosh", v: 0.45 }, { t: eng, f: "whoosh", v: 0.45 }, { t: fin, f: "whoosh", v: 0.5 }, { t: fin + 0.15, f: "ding", v: 0.32 }];
  const H1: React.CSSProperties = { fontWeight: 900, fontSize: 104, lineHeight: 1.04, letterSpacing: -4 };
  const carte: React.CSSProperties = { background: "rgba(255,255,255,0.07)", border: "2px solid rgba(255,255,255,0.14)", borderRadius: 36, padding: "38px 40px", fontWeight: 900, fontSize: 58, lineHeight: 1.1, letterSpacing: -1.5 };
  return (
    <AbsoluteFill style={{ fontFamily, color: "#fff" }}>
      <Fond />

      {/* 1. Le problème */}
      <Moment from={0} to={logo - 0.1}>
        <div style={{ position: "absolute", left: 130, top: 96, right: 130 }}>
          <Monte at={0.05} style={H1}>Ses journées : sur les chantiers.</Monte>
          <Monte at={at(0, "Pas") - 0.1} style={{ ...H1, color: AMBER }}>Pas derrière un bureau.</Monte>
        </div>
        <div style={{ position: "absolute", left: 130, top: 410, width: 900, display: "flex", flexWrap: "wrap", gap: 24 }}>
          {[["planning", "Le planning"], ["équipe", "L'équipe"], ["matériel", "Le matériel"], ["sous-traitants", "Les sous-traitants"], ["tickets", "Les tickets"]].map(([m, texte]) => (
            <Surgit key={m} at={at(1, m) - 0.05}>
              <div style={{ background: "#fff", color: "#0f172a", fontWeight: 900, fontSize: 56, padding: "22px 44px", borderRadius: 999, whiteSpace: "nowrap", boxShadow: "0 18px 44px rgba(0,0,0,0.4)" }}>{texte}</div>
            </Surgit>
          ))}
        </div>
        {[["SMS", "Dans des SMS", -4], ["carnet", "Sur un carnet", 3], ["tête", "Dans la tête", -2]].map(([m, texte, rot], k) => (
          <Pop key={m as string} at={at(2, m as string) - 0.05} rot={rot as number} style={{ left: 1130 + [0, 200, 60][k], top: 400 + k * 160 }}>
            <div style={{ background: "#fde68a", color: "#1f2937", fontWeight: 900, fontSize: 66, padding: "24px 38px", borderRadius: 10, whiteSpace: "nowrap", boxShadow: "0 22px 50px rgba(0,0,0,0.45)" }}>{texte}</div>
          </Pop>
        ))}
      </Moment>

      {/* 2. GestChantier */}
      <Moment from={logo} to={v - 0.1}>
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", paddingBottom: 190 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 50 }}>
            <Logo size={230} />
            <div>
              <div style={{ fontWeight: 900, fontSize: 160, letterSpacing: -7, lineHeight: 1 }}>GestChantier</div>
              <div style={{ color: "#cbd5e1", fontWeight: 500, fontSize: 56, marginTop: 14 }}>Le suivi de chantier des artisans</div>
            </div>
          </div>
        </AbsoluteFill>
      </Moment>

      {/* 3. Le village, bâtiment par bâtiment : le dessin à gauche, l'écran de l'appli à droite */}
      <World from={v} to={eng - 0.1} cams={cams} etats={etats} boite={{ left: 70, top: 128, width: 1120, height: 760, radius: 46, fy: 0.5 }}
        cache={[{ from: deb(6), to: at(6, "devient") - 0.3, lieux: ["todos", "projects", "messages"] }, { from: deb(8), to: deb(9), lieux: ["planning"] }, { from: deb(10), to: deb(11), lieux: ["tools"] }, { from: deb(12), to: deb(13), lieux: ["tools", "team"] }]} />
      <Titre chapitres={chapitres} to={eng - 0.1} />
      <div style={{ position: "absolute", left: 1236, top: -112, width: 1080, height: 1920, scale: "0.6", transformOrigin: "0 0" }}>
        <Phone shots={shots} end={eng - 0.1} />
      </div>

      {/* 4. D'où ça vient, et où ça va */}
      <Moment from={eng} to={at(15) - 0.45}>
        <div style={{ position: "absolute", left: 130, top: 250 }}>
          <Petit>D'où ça vient</Petit>
          <Monte at={eng + 0.15} style={{ ...H1, fontSize: 150, marginTop: 24 }}>Fait à Montpellier,</Monte>
          <Monte at={at(14, "par") - 0.1} style={{ ...H1, fontSize: 150, color: AMBER }}>par BabTech.</Monte>
        </div>
      </Moment>
      <Moment from={at(15) - 0.35} to={at(16) - 0.45}>
        <div style={{ position: "absolute", left: 130, top: 130, width: 900 }}>
          <Petit>Pour qui</Petit>
          <Monte at={at(15) - 0.2} style={{ ...H1, marginTop: 24 }}>Construit pour les artisans,</Monte>
          <Monte at={at(15, "avec") - 0.1} style={{ ...H1, color: AMBER }}>avec leurs retours.</Monte>
        </div>
        {[["Chaque", "« Il me manque ça… »", 1130, 170], ["compte", "« Et si on pouvait… »", 1230, 330]].map(([m, texte, x, y]) => (
          <Pop key={m as string} at={at(15, m as string)} style={{ left: x as number, top: y as number }}>
            <div style={{ background: "#fff", color: "#0f172a", fontWeight: 900, fontSize: 52, padding: "26px 40px", borderRadius: "40px 40px 40px 8px", whiteSpace: "nowrap", boxShadow: "0 20px 50px rgba(0,0,0,0.45)" }}>{texte}</div>
          </Pop>
        ))}
        <Pop at={at(15, "améliorer") - 0.3} style={{ left: 1170, top: 530 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 24, background: "rgba(16,185,129,0.16)", border: "3px solid #10b981", color: "#fff", fontWeight: 900, fontSize: 56, padding: "24px 44px 24px 28px", borderRadius: 999, whiteSpace: "nowrap" }}><Coche />C'est ajouté</div>
        </Pop>
      </Moment>
      <Moment from={at(16) - 0.35} to={at(17) - 0.45}>
        <div style={{ position: "absolute", left: 130, top: 130, right: 130 }}>
          <Petit>La suite</Petit>
          <Monte at={at(16) - 0.2} style={{ ...H1, marginTop: 24 }}>Ce n'est qu'un début.</Monte>
          <Monte at={at(16, "Je") - 0.1} style={{ ...H1, color: AMBER }}>Mois après mois.</Monte>
        </div>
        <div style={{ position: "absolute", left: 130, right: 130, top: 560, height: 8, borderRadius: 4, background: "rgba(255,255,255,0.16)" }} />
        {["Planning", "Village", "Sous-traitants", "Comptabilité", "La suite…"].map((texte, k) => (
          <Pop key={texte} at={at(16) + 0.5 + k * 0.75} style={{ left: 130 + k * 360, top: 517 }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 22 }}>
              {k < 4 ? <Coche size={86} /> : <div style={{ width: 86, height: 86, borderRadius: "50%", background: AMBER, boxShadow: "0 0 50px rgba(245,158,11,0.8)" }} />}
              <div style={{ fontWeight: 900, fontSize: 43, letterSpacing: -1, whiteSpace: "nowrap", color: k < 4 ? "#fff" : AMBER }}>{texte}</div>
            </div>
          </Pop>
        ))}
      </Moment>
      <Moment from={at(17) - 0.35} to={at(18) - 0.45}>
        <div style={{ position: "absolute", left: 130, top: 130 }}>
          <Petit>Bientôt</Petit>
          <Monte at={at(17) - 0.2} style={{ ...H1, marginTop: 24 }}>Ce qui arrive.</Monte>
        </div>
        {[["village", "Ton village aux couleurs de ton entreprise"], ["portfolio", "Le portfolio de tes réalisations"], ["site", "Ton site internet relié à tes chantiers"]].map(([m, texte], k) => (
          <Pop key={m} at={at(17, m) - 0.15} style={{ left: 130 + k * 565, top: 400, width: 525 }}>
            <div style={{ ...carte, height: 400, boxSizing: "border-box", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
              <div style={{ width: 84, height: 84, borderRadius: 24, background: AMBER, color: "#111827", fontSize: 50, display: "flex", alignItems: "center", justifyContent: "center" }}>{k + 1}</div>
              {texte}
            </div>
          </Pop>
        ))}
      </Moment>
      <Moment from={at(18) - 0.35} to={fin - 0.1}>
        <div style={{ position: "absolute", left: 130, top: 130 }}>
          <Petit>Mon engagement</Petit>
        </div>
        {[["outil", "Un outil clair"], ["gagner", "Qui te fait gagner du temps"], ["respecte", "Qui respecte tes données"]].map(([m, texte], k) => (
          <Pop key={m} at={at(18, m) - 0.15} style={{ left: 130, top: 240 + k * 190 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 36, fontWeight: 900, fontSize: 100, letterSpacing: -3.5, whiteSpace: "nowrap" }}><Coche size={112} />{texte}</div>
          </Pop>
        ))}
      </Moment>

      {/* 5. L'invitation */}
      <Moment from={fin} to={total + 1}>
        <AbsoluteFill style={{ alignItems: "center", paddingTop: 140 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
            <Logo size={150} />
            <div style={{ fontWeight: 900, fontSize: 130, letterSpacing: -6 }}>GestChantier</div>
          </div>
          <Monte at={fin + 0.25} style={{ marginTop: 56, background: AMBER, color: "#111827", fontWeight: 900, fontSize: 76, padding: "30px 70px", borderRadius: 999, boxShadow: "0 24px 70px rgba(245,158,11,0.45)" }}>Essaie-le gratuitement</Monte>
          <Monte at={fin + 0.45} style={{ marginTop: 40, fontWeight: 900, fontSize: 70, letterSpacing: -2 }}>gestchantier.babtech.fr</Monte>
          <Monte at={at(19, "dis-moi") - 0.1} style={{ marginTop: 22, color: "#cbd5e1", fontWeight: 500, fontSize: 50 }}>Et dis-moi ce qui te manque.</Monte>
          <Monte at={at(20, "Pilote") - 0.1} style={{ marginTop: 52, color: AMBER, fontWeight: 900, fontSize: 58, letterSpacing: -1 }}>Pilote ton entreprise comme un village.</Monte>
        </AbsoluteFill>
      </Moment>

      <Sous pages={lu.pages.filter((p) => p.s < v || (p.s >= eng - 0.3 && p.s < at(20) - 0.2))} top={905} height={150} size={54} marge={110} maj={false} />
      <Sous pages={deux.pages.filter((p) => p.s >= v && p.s < eng - 0.3)} top={896} height={176} size={48} marge={70} droite={730} maj={false} />
      <Audio src={staticFile("voix/presentation.mp3")} />
      <Audio src={staticFile("sons/fond.mp3")} volume={(f) => 0.5 * interpolate(f / fps, [0, 1.5, total - 3, total], [0, 1, 1, 0], clamp)} />
      {sons.map((e, k) => (
        <Sequence key={k} from={Math.max(0, Math.round(e.t * fps))} layout="none">
          <Audio src={staticFile(`sons/${e.f}.wav`)} volume={e.v} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
