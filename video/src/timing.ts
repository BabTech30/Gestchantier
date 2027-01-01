// Transforme le minutage mot a mot de la voix en phrases et en pages de sous-titres.
export type Word = { t: string; s: number; e: number };
export type Voix = { sentences: string[]; words: Word[] };
export type Shown = { text: string; s: number; e: number };
export type Page = { words: Shown[]; s: number; e: number };

const isWord = (x: string) => /[\p{L}\p{N}]/u.test(x);

export const buildTimeline = (v: Voix) => {
  let i = 0;
  const sentences = v.sentences.map((text) => {
    const raw = text.split(/\s+/);
    // mots affiches : la ponctuation isolee (« ? », « : ») se colle au mot precedent
    const shown: Shown[] = [];
    for (const tok of raw) {
      if (!isWord(tok)) { if (shown.length) shown[shown.length - 1].text += "\u00a0" + tok; continue; }
      const w = v.words[i++];
      if (!w) throw new Error("Minutage incomplet pour : " + text);
      const prev = shown[shown.length - 1];
      if (prev && prev.text === "Gest" && tok.startsWith("Chantier")) { prev.text = "Gest" + tok; prev.e = w.e; continue; }
      shown.push({ text: tok, s: w.s, e: w.e });
    }
    return { text, shown, start: shown[0].s, end: shown[shown.length - 1].e, firstWord: i - raw.filter(isWord).length };
  });
  if (i !== v.words.length) throw new Error(`Le texte (${i} mots) et la voix (${v.words.length} mots) ne correspondent pas`);

  const pages: Page[] = [];
  for (const sen of sentences) {
    let cur: Shown[] = [];
    const flush = () => { if (cur.length) pages.push({ words: cur, s: cur[0].s, e: cur[cur.length - 1].e }); cur = []; };
    for (const w of sen.shown) {
      const chars = cur.reduce((n, x) => n + x.text.length, 0) + w.text.length;
      if (cur.length >= 3 || (cur.length && chars > 17)) flush();
      cur.push(w);
      if (/[.?!:,]$/.test(w.text)) flush();
    }
    flush();
    // pas de mot orphelin en fin de phrase : on lui donne le dernier mot de la page d'avant
    const last = pages[pages.length - 1], prev = pages[pages.length - 2];
    if (last && prev && last.words.length === 1 && prev.words.length >= 2 && sen.shown.includes(prev.words[0]) && !/[:,]$/.test(prev.words[prev.words.length - 1].text)) {
      last.words.unshift(prev.words.pop()!);
      last.s = last.words[0].s; prev.e = prev.words[prev.words.length - 1].e;
    }
  }
  pages.forEach((p, k) => { p.e = k + 1 < pages.length ? Math.min(pages[k + 1].s, p.e + 0.6) : p.e + 0.5; });

  // at(phrase, mot) : instant (en secondes) ou le mot est prononce
  const at = (sentence: number, word = 0) => v.words[sentences[sentence].firstWord + word].s;
  return { sentences, pages, at, duration: v.words[v.words.length - 1].e };
};
export type Timeline = ReturnType<typeof buildTimeline>;
