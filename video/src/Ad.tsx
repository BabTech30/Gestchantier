// Video verticale (1080 x 1920) : accroche, plans sur l'appli dans un telephone,
// sous-titres cales sur la voix, appel a l'action.
import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import { loadFont } from "@remotion/google-fonts/Inter";
import { buildTimeline, type Page } from "./timing";
import { PLANS, VOIX, type Hook, type Note, type Plan, type Shot } from "./videos";

export const { fontFamily } = loadFont("normal", { weights: ["500", "700", "900"], subsets: ["latin"] });

export const INK = "#070b16";
export const AMBER = "#f59e0b";
export const OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// Telephone : largeur de l'ecran affiche et position du haut
export const SW = 734;
export const SH = (SW * 844) / 390;
const PHONE_TOP = 262;
const FOCUS_Y = 425; // hauteur ou l'on amene le detail montre
const CLEAR_H = 880; // hauteur d'ecran visible avant le fondu du bas

export const useTime = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return frame / fps;
};

export const Background: React.FC = () => {
  const t = useTime();
  return (
    <AbsoluteFill style={{ backgroundColor: INK }}>
      <div style={{ position: "absolute", width: 1100, height: 1100, borderRadius: "50%", left: 380 + Math.sin(t * 0.5) * 60, top: -420 + Math.cos(t * 0.4) * 40, background: "radial-gradient(circle, rgba(245,158,11,0.34), rgba(245,158,11,0) 65%)" }} />
      <div style={{ position: "absolute", width: 1200, height: 1200, borderRadius: "50%", left: -620 + Math.cos(t * 0.45) * 50, top: 980 + Math.sin(t * 0.5) * 50, background: "radial-gradient(circle, rgba(56,189,248,0.2), rgba(56,189,248,0) 65%)" }} />
    </AbsoluteFill>
  );
};

// --- Accroche -------------------------------------------------------------
export const Pop: React.FC<{ at: number; children: React.ReactNode; style?: React.CSSProperties; rot?: number }> = ({ at, children, style, rot = 0 }) => {
  const t = useTime();
  if (t < at) return null;
  return (
    <div
      style={{
        position: "absolute",
        ...style,
        opacity: interpolate(t, [at, at + 0.08], [0, 1], clamp),
        scale: interpolate(t, [at, at + 0.28], [0.4, 1], { ...clamp, easing: Easing.bezier(0.34, 1.56, 0.64, 1) }),
        rotate: `${rot}deg`,
      }}
    >
      {children}
    </div>
  );
};

const PaperNote: React.FC<{ note: Note }> = ({ note }) => (
  <Pop at={note.t} rot={note.rot} style={{ left: note.x, top: note.y }}>
    <div style={{ background: "#fde68a", color: "#1f2937", fontWeight: 900, fontSize: 66, padding: "26px 38px", borderRadius: 10, boxShadow: "0 22px 50px rgba(0,0,0,0.45)", whiteSpace: "nowrap" }}>{note.text}</div>
  </Pop>
);

export const HookScene: React.FC<{ hook: Hook; end: number }> = ({ hook, end }) => {
  const t = useTime();
  if (t > end + 0.12) return null;
  const leave = { opacity: interpolate(t, [end - 0.12, end + 0.1], [1, 0], clamp), scale: interpolate(t, [end - 0.12, end + 0.1], [1, 0.92], clamp) };
  if (hook.kind === "notes") {
    return (
      <AbsoluteFill style={leave}>
        {hook.headline.map((line, k) => (
          <Pop key={line} at={-0.06 + k * 0.14} style={{ left: 70, right: 70, top: 300 + k * 168 }}>
            <div style={{ fontWeight: 900, fontSize: hook.headline.some((l) => l.length > 10) ? 138 : 158, lineHeight: 1, letterSpacing: -4, color: k === hook.headline.length - 1 ? AMBER : "#fff" }}>{line}</div>
          </Pop>
        ))}
        {hook.notes.map((n) => <PaperNote key={n.text} note={n} />)}
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={leave}>
      <Pop at={-0.08} style={{ left: 70, top: 330 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <div style={{ width: 96, height: 96, borderRadius: "50%", background: "#334155", color: "#fff", fontWeight: 900, fontSize: 46, display: "flex", alignItems: "center", justifyContent: "center" }}>M</div>
          <div style={{ color: "#cbd5e1", fontWeight: 700, fontSize: 44 }}>{hook.from}</div>
        </div>
      </Pop>
      <Pop at={-0.04} style={{ left: 70, top: 470, width: 860 }}>
        <div style={{ background: "#fff", color: "#0f172a", fontWeight: 900, fontSize: 88, lineHeight: 1.08, letterSpacing: -2, padding: "44px 50px", borderRadius: "50px 50px 50px 10px", boxShadow: "0 30px 70px rgba(0,0,0,0.5)" }}>{hook.main}</div>
      </Pop>
      {hook.notes.map((n) => (
        <Pop key={n.text} at={n.t} style={{ left: n.x, top: n.y }}>
          <div style={{ background: "#e2e8f0", color: "#0f172a", fontWeight: 900, fontSize: 60, padding: "24px 38px", borderRadius: "36px 36px 36px 8px", boxShadow: "0 18px 40px rgba(0,0,0,0.4)", whiteSpace: "nowrap" }}>{n.text}</div>
        </Pop>
      ))}
    </AbsoluteFill>
  );
};

// --- Telephone ------------------------------------------------------------
type Pose = { fx: number; fy: number; zoom: number };
const poseOf = (s: Shot): Pose => ({ fx: s.fx ?? 0.5, fy: s.fy, zoom: s.zoom });

const Screen: React.FC<{ shot: Shot; pose: Pose; age: number; fresh: boolean; tapAge: number }> = ({ shot, pose, age, fresh, tapAge }) => {
  const zoom = pose.zoom * (1 + 0.035 * Math.min(1, age / 3));
  const w = SW * zoom;
  const h = SH * zoom;
  const left = Math.min(0, Math.max(SW - w, SW / 2 - pose.fx * w));
  const top = Math.min(0, Math.max(CLEAR_H - h, FOCUS_Y - pose.fy * h));
  return (
    <div
      style={{
        position: "absolute", left, top, width: w, height: h,
        opacity: fresh ? interpolate(age, [0, 0.1], [0, 1], clamp) : 1,
        translate: fresh ? `0px ${interpolate(age, [0, 0.22], [46, 0], { ...clamp, easing: OUT })}px` : "0px 0px",
      }}
    >
      <Img src={staticFile(`ecrans/${shot.img}.png`)} style={{ width: "100%", height: "100%", display: "block" }} />
      {shot.ring ? (
        <div
          style={{
            position: "absolute",
            left: `${shot.ring.x * 100}%`, top: `${shot.ring.y * 100}%`, width: `${shot.ring.w * 100}%`, height: `${shot.ring.h * 100}%`,
            border: `8px solid ${AMBER}`, borderRadius: 26, boxSizing: "border-box",
            boxShadow: "0 0 0 6px rgba(245,158,11,0.28), 0 0 50px rgba(245,158,11,0.75)",
            opacity: interpolate(age, [0.18, 0.32], [0, 1], clamp),
            scale: interpolate(age, [0.18, 0.5], [1.18, 1], { ...clamp, easing: OUT }),
          }}
        />
      ) : null}
      {shot.tap && tapAge < 0.6 ? (
        <>
          <div
            style={{
              position: "absolute", left: `${shot.tap.x * 100}%`, top: `${shot.tap.y * 100}%`, width: 150, height: 150, marginLeft: -75, marginTop: -75,
              borderRadius: "50%", border: `10px solid ${AMBER}`, boxSizing: "border-box",
              opacity: interpolate(tapAge, [0, 0.1, 0.55], [0, 1, 0], clamp),
              scale: interpolate(tapAge, [0, 0.55], [0.35, 1.5], { ...clamp, easing: OUT }),
            }}
          />
          <div
            style={{
              position: "absolute", left: `${shot.tap.x * 100}%`, top: `${shot.tap.y * 100}%`, width: 70, height: 70, marginLeft: -35, marginTop: -35,
              borderRadius: "50%", background: "rgba(245,158,11,0.85)", boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
              opacity: interpolate(tapAge, [0, 0.06, 0.3, 0.45], [0, 1, 1, 0], clamp),
              scale: interpolate(tapAge, [0, 0.12, 0.3], [1.3, 0.85, 1], clamp),
            }}
          />
        </>
      ) : null}
    </div>
  );
};

export const Phone: React.FC<{ shots: Shot[]; end: number }> = ({ shots, end }) => {
  const t = useTime();
  const start = shots[0].t;
  if (t < start - 0.05 || t > end + 0.3) return null;
  let k = 0;
  while (k + 1 < shots.length && shots[k + 1].t <= t) k++;
  const shot = shots[k];
  const prev = k > 0 ? shots[k - 1] : null;
  const age = t - shot.t;
  const sameImg = !!prev && (prev.img === shot.img || !!shot.cont);
  const m = sameImg ? interpolate(age, [0, 0.5], [0, 1], { ...clamp, easing: OUT }) : 1;
  const a = prev && sameImg ? poseOf(prev) : poseOf(shot);
  const b = poseOf(shot);
  const pose = { fx: a.fx + (b.fx - a.fx) * m, fy: a.fy + (b.fy - a.fy) * m, zoom: a.zoom + (b.zoom - a.zoom) * m };
  return (
    <AbsoluteFill
      style={{
        translate: `0px ${interpolate(t, [start, start + 0.5], [1500, 0], { ...clamp, easing: OUT })}px`,
        opacity: interpolate(t, [end, end + 0.22], [1, 0], clamp),
        scale: interpolate(t, [end, end + 0.25], [1, 0.9], clamp),
      }}
    >
      <div style={{ position: "absolute", left: (1080 - SW) / 2 - 18, top: PHONE_TOP - 18, width: SW + 36, height: SH + 36, borderRadius: 86, background: "#0b1220", boxShadow: "0 0 0 3px #334155, 0 50px 120px rgba(0,0,0,0.7)" }} />
      <div style={{ position: "absolute", left: (1080 - SW) / 2, top: PHONE_TOP, width: SW, height: SH, borderRadius: 68, overflow: "hidden", background: "#f1f5f9" }}>
        {prev && !sameImg && age < 0.22 ? <Screen shot={prev} pose={poseOf(prev)} age={3} fresh={false} tapAge={9} /> : null}
        <Screen key={sameImg ? "pan" : `${k}`} shot={shot} pose={pose} age={sameImg ? (shot.ring ? age : 3) : age} fresh={!sameImg && k > 0} tapAge={age} />
      </div>
    </AbsoluteFill>
  );
};

export const Label: React.FC<{ shots: Shot[]; end: number }> = ({ shots, end }) => {
  const t = useTime();
  if (t < shots[0].t + 0.2 || t > end) return null;
  let k = 0;
  while (k + 1 < shots.length && shots[k + 1].t <= t) k++;
  let first = k; // instant ou ce libelle est apparu
  while (first > 0 && shots[first - 1].label === shots[k].label) first--;
  const since = t - Math.max(shots[first].t, shots[0].t + 0.2);
  return (
    <div style={{ position: "absolute", top: 138, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
      <div
        style={{
          background: AMBER, color: "#111827", fontWeight: 900, fontSize: 50, padding: "16px 38px", borderRadius: 999, letterSpacing: -0.5,
          boxShadow: "0 14px 40px rgba(245,158,11,0.35)",
          scale: interpolate(since, [0, 0.25], [0.7, 1], { ...clamp, easing: Easing.bezier(0.34, 1.56, 0.64, 1) }),
          opacity: interpolate(since, [0, 0.1], [0, 1], clamp),
        }}
      >
        {shots[k].label}
      </div>
    </div>
  );
};

// --- Appel a l'action -----------------------------------------------------
export const Cta: React.FC<{ at: number; sub?: string; last?: string }> = ({ at, sub = "Tes chantiers dans ta poche", last = "Lien en bio" }) => {
  const t = useTime();
  if (t < at) return null;
  const rise = (d: number) => ({
    opacity: interpolate(t, [at + d, at + d + 0.18], [0, 1], clamp),
    translate: `0px ${interpolate(t, [at + d, at + d + 0.45], [70, 0], { ...clamp, easing: OUT })}px`,
  });
  return (
    <AbsoluteFill style={{ alignItems: "center" }}>
      <div style={{ marginTop: 300, width: 250, height: 250, borderRadius: 60, background: "linear-gradient(135deg, #fbbf24, #f59e0b)", color: "#111827", fontWeight: 900, fontSize: 124, letterSpacing: -5, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 30px 90px rgba(245,158,11,0.45)", ...rise(0.05), scale: interpolate(t, [at + 0.05, at + 0.4], [0.5, 1], { ...clamp, easing: Easing.bezier(0.34, 1.56, 0.64, 1) }) }}>GC</div>
      <div style={{ marginTop: 50, color: "#fff", fontWeight: 900, fontSize: 124, letterSpacing: -5, ...rise(0.15) }}>GestChantier</div>
      <div style={{ marginTop: 14, color: "#cbd5e1", fontWeight: 500, fontSize: 54, ...rise(0.25) }}>{sub}</div>
      <div style={{ marginTop: 84, background: AMBER, color: "#111827", fontWeight: 900, fontSize: 64, padding: "34px 64px", borderRadius: 999, boxShadow: "0 24px 70px rgba(245,158,11,0.45)", ...rise(0.38), scale: 1 + 0.025 * Math.sin((t - at) * 7) }}>Teste-le gratuitement</div>
      <div style={{ marginTop: 44, color: "#fff", fontWeight: 700, fontSize: 56, ...rise(0.5) }}>{last}</div>
    </AbsoluteFill>
  );
};

// --- Sous-titres ----------------------------------------------------------
const STROKE = [[-6, 0], [6, 0], [0, -6], [0, 6], [-4, -4], [4, -4], [-4, 4], [4, 4]].map(([x, y]) => `${x}px ${y}px 0 ${INK}`).join(", ") + ", 0 12px 30px rgba(0,0,0,0.8)";

const Captions: React.FC<{ pages: Page[] }> = ({ pages }) => {
  const t = useTime();
  const page = pages.find((p) => t >= p.s - 0.03 && t < p.e);
  if (!page) return null;
  const since = t - (page.s - 0.03);
  return (
    <div style={{ position: "absolute", left: 90, right: 90, top: 1280, height: 230, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center", fontWeight: 900, fontSize: 92, lineHeight: 1.08, letterSpacing: -2, textTransform: "uppercase", textShadow: STROKE, scale: interpolate(since, [0, 0.12], [0.86, 1], { ...clamp, easing: OUT }) }}>
        {page.words.map((w, k) => {
          const next = page.words[k + 1];
          const active = t >= w.s - 0.03 && (next ? t < next.s - 0.03 : true);
          return (
            <span key={k} style={{ color: active ? AMBER : "#fff", display: "inline-block", margin: "0 12px", scale: active ? 1.07 : 1 }}>
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};

// --- Sons (fabriques maison, libres de droits) -----------------------------
const Sounds: React.FC<{ plan: Plan }> = ({ plan }) => {
  const { fps } = useVideoConfig();
  const events: { t: number; file: string; volume: number }[] = [
    ...plan.hook.notes.map((n) => ({ t: n.t, file: "pop", volume: 0.3 })),
    { t: plan.shots[0].t - 0.12, file: "whoosh", volume: 0.8 },
    ...plan.shots.slice(1).filter((sh, k) => sh.img !== plan.shots[k].img).map((sh) => ({ t: sh.t, file: "tick", volume: 0.45 })),
    { t: plan.cta - 0.1, file: "whoosh", volume: 0.7 },
    { t: plan.cta + 0.12, file: "ding", volume: 0.4 },
  ];
  return (
    <>
      {events.map((e, k) => (
        <Sequence key={k} from={Math.max(0, Math.round(e.t * fps))} layout="none">
          <Audio src={staticFile(`sons/${e.file}.wav`)} volume={e.volume} />
        </Sequence>
      ))}
    </>
  );
};

// --- Assemblage -----------------------------------------------------------
export const Ad: React.FC<{ id: string }> = ({ id }) => {
  const tl = React.useMemo(() => buildTimeline(VOIX[id]), [id]);
  const plan = React.useMemo(() => PLANS[id](tl), [id, tl]);
  const hookEnd = plan.shots[0].t;
  return (
    <AbsoluteFill style={{ fontFamily, color: "#fff" }}>
      <Background />
      <Phone shots={plan.shots} end={plan.cta} />
      {/* fondu du bas : le telephone s'efface, les sous-titres restent lisibles */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 1090, bottom: 0, background: `linear-gradient(to bottom, rgba(7,11,22,0) 0%, ${INK} 20%, ${INK} 100%)` }} />
      <HookScene hook={plan.hook} end={hookEnd} />
      <Label shots={plan.shots} end={plan.cta} />
      <Cta at={plan.cta} />
      <Captions pages={tl.pages} />
      <Audio src={staticFile(`voix/${id}.mp3`)} />
      <Sounds plan={plan} />
    </AbsoluteFill>
  );
};
