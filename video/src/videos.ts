// Le decoupage de chaque video : accroche, plans sur l'appli, appel a l'action.
// Les instants viennent de la voix : at(phrase, mot).
import type { Timeline } from "./timing";
import planning from "./voix/planning.json";
import journal from "./voix/journal.json";
import poche from "./voix/poche.json";
import type { Voix } from "./timing";
import zones from "./zones.json";

export type Ring = { x: number; y: number; w: number; h: number };
// cont : meme ecran que le plan d'avant, dans un autre etat (pas de transition) ; tap : un doigt appuie a cet endroit
export type Shot = { t: number; img: string; label: string; fx?: number; fy: number; zoom: number; ring?: Ring; cont?: boolean; tap?: { x: number; y: number } };
export type Note = { t: number; text: string; x: number; y: number; rot: number };
export type Hook =
  | { kind: "notes"; headline: string[]; notes: Note[] }
  | { kind: "bubbles"; from: string; main: string; notes: Note[] };
export type Plan = { hook: Hook; shots: Shot[]; cta: number };

export const VOIX: Record<string, Voix> = { planning, journal, poche };

// Amene une zone relevee a la capture au centre de l'ecran et l'entoure.
const focus = (name: keyof typeof zones, zoom: number) => {
  const z = zones[name];
  return { fx: z.x + z.w / 2, fy: z.y + z.h / 2, zoom, ring: z };
};
const center = (name: keyof typeof zones) => ({ x: zones[name].x + zones[name].w / 2, y: zones[name].y + zones[name].h / 2 });
// cadrage sur la colonne du lundi, noms des gars visibles
const LUNDI = { fx: 0.45, fy: center("planning-lundi").y, zoom: 1.28 };
const TOP = 0.255; // cadrage « haut de l'ecran »

export const PLANS: Record<string, (tl: Timeline) => Plan> = {
  planning: ({ at }) => ({
    hook: {
      kind: "notes",
      headline: ["TON", "PLANNING ?"],
      notes: [
        { t: at(1, 0), text: "sur un carton", x: 90, y: 760, rot: -7 },
        { t: at(1, 3), text: "dans ta tête", x: 500, y: 900, rot: 5 },
        { t: at(1, 7), text: "dans 15 SMS", x: 170, y: 1050, rot: -3 },
      ],
    },
    shots: [
      { t: at(2) - 0.1, img: "patron-planning-a", label: "Le patron", fy: TOP, zoom: 1.0 },
      { t: at(2, 2), img: "patron-planning-a", label: "Le patron", ...LUNDI },
      { t: at(2, 4), img: "patron-planning-b", label: "Le patron", ...LUNDI, cont: true, tap: center("planning-karim") },
      { t: at(2, 8), img: "patron-planning", label: "Le patron", ...LUNDI, cont: true, tap: center("planning-theo") },
      { t: at(3) - 0.1, img: "compagnon-semaine", label: "Le compagnon", fy: 0.5, zoom: 1.05 },
      { t: at(3, 7), img: "compagnon-semaine", label: "Le compagnon", ...focus("semaine-demain", 1.18) },
      { t: at(4) - 0.1, img: "compagnon-jour", label: "Le compagnon", ...focus("jour-chantier", 1.15) },
    ],
    cta: at(5) - 0.15,
  }),
  journal: ({ at }) => ({
    hook: {
      kind: "bubbles",
      from: "M. Martin · client",
      main: "Vous en êtes où sur mon chantier\u00a0?",
      notes: [
        { t: at(1, 0), text: "Alors ?", x: 560, y: 900, rot: 0 },
        { t: at(1, 2), text: "Des nouvelles ?", x: 380, y: 1030, rot: 0 },
        { t: at(1, 3), text: "???", x: 720, y: 1150, rot: 0 },
      ],
    },
    shots: [
      { t: at(2) - 0.1, img: "patron-journal", label: "Le journal du chantier", fy: TOP, zoom: 1.0 },
      { t: at(2, 5), img: "patron-journal", label: "Une photo", ...focus("journal-photo", 1.2) },
      { t: at(2, 8), img: "patron-journal", label: "Une note", ...focus("journal-note", 1.2) },
      { t: at(2, 11), img: "patron-journal", label: "Le journal du chantier", fy: 0.56, zoom: 1.0 },
      { t: at(3) - 0.1, img: "patron-accueil", label: "Le patron", fy: TOP, zoom: 1.08 },
      { t: at(3, 7), img: "patron-chantiers", label: "Le patron", fy: 0.42, zoom: 1.08 },
      { t: at(4) - 0.1, img: "patron-journal", label: "Qui, quand, quoi", ...focus("journal-auteur", 1.55) },
    ],
    cta: at(5) - 0.15,
  }),
  poche: ({ at }) => ({
    hook: {
      kind: "notes",
      headline: ["TU AS MIEUX", "À FAIRE"],
      notes: [
        { t: at(0, 6), text: "les appels", x: 80, y: 780, rot: -6 },
        { t: at(0, 8), text: "les SMS", x: 560, y: 860, rot: 6 },
        { t: at(0, 10), text: "les post-it", x: 150, y: 1000, rot: 3 },
        { t: at(0, 11), text: "le carnet", x: 560, y: 1080, rot: -5 },
      ],
    },
    shots: [
      { t: at(1, 0) - 0.1, img: "patron-chantiers", label: "Chantiers", fy: 0.38, zoom: 1.08 },
      { t: at(1, 1), img: "patron-planning", label: "Planning", fy: 0.42, zoom: 1.08 },
      { t: at(1, 2), img: "patron-taches", label: "Tâches", fy: 0.45, zoom: 1.08 },
      { t: at(1, 3), img: "patron-materiel", label: "Matériel", fy: 0.45, zoom: 1.08 },
      { t: at(1, 4), img: "patron-outillage", label: "Outillage", fy: 0.45, zoom: 1.08 },
      { t: at(1, 5), img: "patron-accueil", label: "Tout au même endroit", fy: TOP, zoom: 1.0 },
      { t: at(2, 0) - 0.1, img: "patron-accueil", label: "Le patron pilote", fy: 0.3, zoom: 1.18 },
      { t: at(2, 3), img: "patron-planning", label: "Le chef organise", ...LUNDI },
      { t: at(2, 6), img: "compagnon-jour", label: "Le compagnon sait", ...focus("jour-chantier", 1.15) },
      { t: at(3) - 0.1, img: "compagnon-semaine", label: "iPhone et Android", fy: 0.45, zoom: 1.0 },
    ],
    cta: at(4) - 0.15,
  }),
};
