// Le minutage de la voix (scripts/voix-village.py) : phrases, mots, pages de sous-titres.
export type Mot = { t: string; s: number; e: number };
export type Phrase = { voice: string; text: string; s: number; e: number; words: Mot[] };
export type Recit = { duration: number; sentences: Phrase[] };
export type Page = { words: Mot[]; s: number; e: number; voice: string };

// maxChars, maxWords : la taille d'une page (3 mots pour une vidéo verticale, une ligne entière pour l'horizontale)
export const lire = (v: Recit, maxChars = 17, maxWords = 3) => {
  const pages: Page[] = [];
  for (const sen of v.sentences) {
    const first = pages.length;
    let cur: Mot[] = [];
    const flush = () => { if (cur.length) pages.push({ words: cur, s: cur[0].s, e: cur[cur.length - 1].e, voice: sen.voice }); cur = []; };
    if (maxWords > 3) {
      // lignes entières : chaque bout de phrase se coupe en parts égales, de préférence après une virgule
      let bout: Mot[] = [];
      const coupe = () => {
        const total = bout.reduce((n, x) => n + x.t.length + 1, 0), parts = Math.ceil(total / maxChars), cible = total / parts;
        let c = 0, faites = 0;
        bout.forEach((w, i) => {
          cur.push(w); c += w.t.length + 1;
          if (faites < parts - 1 && i < bout.length - 1 && (c >= cible || (c >= cible * 0.8 && /[,:]$/.test(w.t)))) { flush(); c = 0; faites++; }
        });
        flush(); bout = [];
      };
      for (const w of sen.words) { bout.push(w); if (/[.?!]$/.test(w.t)) coupe(); }
      if (bout.length) coupe();
      continue;
    }
    for (const w of sen.words) {
      const chars = cur.reduce((n, x) => n + x.t.length + 1, 0) + w.t.length;
      if (cur.length >= maxWords || (cur.length && chars > maxChars)) flush();
      cur.push(w);
      if (/[.?!:,…]$/.test(w.t)) flush();
    }
    flush();
    // pas de mot orphelin en fin de phrase
    const last = pages[pages.length - 1], prev = pages[pages.length - 2];
    if (pages.length - first >= 2 && last.words.length === 1 && prev.words.length >= 2 && !/[:,.?!]$/.test(prev.words[prev.words.length - 1].t)) {
      last.words.unshift(prev.words.pop()!); last.s = last.words[0].s; prev.e = prev.words[prev.words.length - 1].e;
    }
  }
  pages.forEach((p, k) => { p.e = k + 1 < pages.length ? Math.min(pages[k + 1].s, p.e + 0.6) : p.e + 0.5; });
  // at(phrase, mot) : l'instant où ce mot est dit ; le mot se donne par son rang ou par un bout de son texte
  const at = (s: number, w: number | string = 0) => {
    const ws = v.sentences[s].words;
    const f = typeof w === "number" ? ws[w] : ws.find((x) => x.t.toLowerCase().includes(w.toLowerCase()));
    if (!f) throw new Error(`Mot « ${w} » introuvable dans la phrase ${s} : ${v.sentences[s].text}`);
    return f.s;
  };
  return { pages, at, fin: (s: number) => v.sentences[s].e, duration: v.duration };
};
export type Lu = ReturnType<typeof lire>;
