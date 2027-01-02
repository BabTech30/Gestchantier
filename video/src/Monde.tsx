// Le village en grand (le vrai dessin de l'appli, relevé par scripts/captures-village.js), la caméra et les sous-titres.
import React from "react";
import { Easing, interpolate } from "remotion";
import { AMBER, clamp, INK, OUT, useTime } from "./Ad";
import type { Page } from "./recit";
import monde from "./monde.json";
import lieux from "./lieux.json";

const ETATS = monde as unknown as Record<string, string>;
const LIEUX = lieux as unknown as Record<string, Record<string, number[]>>;
export type Cam = { t: number; x: number; y: number; w: number; h?: number; d?: number };   // centre et largeur visible, en unités du dessin (390 de large) ; h : la hauteur qui doit rester visible, quel que soit le format
export type Etat = { t: number; k: string };
export type Rond = { t: number; to: number; lieu: string | number[]; texte?: string };
export type Boite = { left: number; top: number; width: number; height: number; radius?: number; fx?: number; fy?: number; vue?: number };   // vue : la part de la hauteur laissée au sujet (le reste va aux sous-titres)

export const lieu = (k: string, etat = "e1") => { const b = LIEUX[etat][k]; if (!b) throw new Error("Lieu inconnu : " + k); return b; };
// amène la caméra sur un bâtiment
export const vers = (t: number, k: string, marge = 2, d?: number, etat = "e1"): Cam => { const b = lieu(k, etat); return { t, x: b[0] + b[2] / 2, y: b[1] + b[3] / 2, w: Math.max(b[2], b[3] * 0.85) * marge, d }; };
export const tout = (t: number, y = 250, d?: number): Cam => ({ t, x: 195, y, w: 390, d });
// cadre un bâtiment en entier, que la vidéo soit large ou haute
export const sur = (t: number, k: string, marge = 1.5, d?: number, etat = "e1"): Cam => { const b = lieu(k, etat); return { t, x: b[0] + b[2] / 2, y: b[1] + b[3] / 2, w: b[2] * marge, h: b[3] * marge, d }; };

export const World: React.FC<{ from: number; to: number; cams: Cam[]; etats: Etat[]; ronds?: Rond[]; boite: Boite; cache?: { lieux: string[]; from?: number; to: number }[]; elan?: number }> = ({ from, to, cams, etats, ronds = [], boite, cache, elan = 0.04 }) => {
  const t = useTime();
  if (t < from - 0.02 || t > to + 0.3) return null;
  let k = 0;
  while (k + 1 < cams.length && cams[k + 1].t <= t) k++;
  const a = cams[Math.max(0, k - 1)], b = cams[k];
  const m = k === 0 ? 1 : interpolate(t - b.t, [0, b.d ?? 0.6], [0, 1], { ...clamp, easing: Easing.bezier(0.45, 0, 0.2, 1) });
  const drift = 1 - elan * Math.min(1, Math.max(0, t - b.t) / 4);   // la caméra avance toujours un peu
  const large = (c: Cam) => Math.max(c.w, c.h ? (c.h * boite.width) / (boite.height * (boite.vue ?? 1)) : 0);
  const cam = { x: a.x + (b.x - a.x) * m, y: a.y + (b.y - a.y) * m, w: (large(a) + (large(b) - large(a)) * m) * drift };
  const s = boite.width / cam.w;
  let e = 0;
  while (e + 1 < etats.length && etats[e + 1].t <= t) e++;
  const html = ETATS[etats[e].k];
  if (!html) throw new Error("État inconnu : " + etats[e].k);
  return (
    <div
      className="village"
      style={{
        position: "absolute", left: boite.left, top: boite.top, width: boite.width, height: boite.height, borderRadius: boite.radius ?? 0, overflow: "hidden", background: "#cfe8c3",
        opacity: interpolate(t, [from, from + 0.25, to, to + 0.25], [0, 1, 1, 0], clamp),
        scale: interpolate(t, [from, from + 0.5], [1.06, 1], { ...clamp, easing: OUT }),
      }}
    >
      <style>{monde.css + (cache ?? []).filter((c) => t >= (c.from ?? -9) && t < c.to).flatMap((c) => c.lieux).map((k) => ` .village [data-b="${k}"] { display:none; }`).join("")}</style>
      <div style={{ position: "absolute", left: boite.width * (boite.fx ?? 0.5) - cam.x * s, top: (boite.fy ?? 0.5) * boite.height - cam.y * s, width: 390 * s, height: 654 * s }}>
        <div style={{ width: "100%", height: "100%" }} dangerouslySetInnerHTML={{ __html: html }} />
        {ronds.filter((r) => t >= r.t && t < r.to).map((r, i) => {
          const q = typeof r.lieu === "string" ? lieu(r.lieu) : r.lieu, age = t - r.t, pad = 5 * s;
          return (
            <div key={i} style={{ position: "absolute", left: q[0] * s - pad, top: q[1] * s - pad, width: q[2] * s + 2 * pad, height: q[3] * s + 2 * pad, opacity: interpolate(t, [r.t, r.t + 0.1, r.to - 0.15, r.to], [0, 1, 1, 0], clamp) }}>
              <div style={{ position: "absolute", inset: 0, border: `9px solid ${AMBER}`, borderRadius: 30, boxSizing: "border-box", boxShadow: "0 0 0 7px rgba(245,158,11,0.25), 0 0 60px rgba(245,158,11,0.7)", scale: interpolate(age, [0, 0.35], [1.25, 1], { ...clamp, easing: OUT }) }} />
              {r.texte ? (
                <div style={{ position: "absolute", left: "50%", top: -96, translate: "-50% 0", background: AMBER, color: "#111827", fontWeight: 900, fontSize: 46, padding: "12px 30px", borderRadius: 999, whiteSpace: "nowrap", boxShadow: "0 12px 34px rgba(0,0,0,0.3)", scale: interpolate(age, [0, 0.25], [0.6, 1], { ...clamp, easing: Easing.bezier(0.34, 1.56, 0.64, 1) }) }}>{r.texte}</div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// Sous-titres calés sur la voix ; la seconde voix (F) a sa couleur.
const trait = (n: number) => [[-n, 0], [n, 0], [0, -n], [0, n], [-n * 0.7, -n * 0.7], [n * 0.7, -n * 0.7], [-n * 0.7, n * 0.7], [n * 0.7, n * 0.7]].map(([x, y]) => `${x}px ${y}px 0 ${INK}`).join(", ") + ", 0 12px 30px rgba(0,0,0,0.8)";
export const Sous: React.FC<{ pages: Page[]; top: number; height: number; size: number; marge?: number; droite?: number; maj?: boolean }> = ({ pages, top, height, size, marge = 90, droite = marge, maj = true }) => {
  const t = useTime();
  const page = pages.find((p) => t >= p.s - 0.03 && t < p.e);
  if (!page) return null;
  const since = t - (page.s - 0.03), vif = page.voice === "F" ? "#7dd3fc" : AMBER;
  return (
    <div style={{ position: "absolute", left: marge, right: droite, top, height, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ textAlign: "center", fontWeight: 900, fontSize: size, lineHeight: 1.1, letterSpacing: -size / 46, textTransform: maj ? "uppercase" : "none", textShadow: trait(maj ? 6 : 4), scale: interpolate(since, [0, 0.12], [maj ? 0.86 : 0.96, 1], { ...clamp, easing: OUT }) }}>
        {page.words.map((w, k) => {
          const next = page.words[k + 1], active = t >= w.s - 0.03 && (next ? t < next.s - 0.03 : true);
          return <span key={k} style={{ color: active ? vif : "#fff", display: "inline-block", margin: `0 ${size * 0.13}px`, scale: active && maj ? 1.07 : 1 }}>{w.t}</span>;
        })}
      </div>
    </div>
  );
};
