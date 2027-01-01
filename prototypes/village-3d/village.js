// Prototype : le village en vraie 3D. Une maquette, une seule lumiere avec ombres portees, des couleurs par sommet (peu d'appels de dessin).
const $ = s => document.querySelector(s), msg = $('#msg'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mode = $('#mode');
mode.onclick = e => { const b = e.target.closest('button'); if (!b) return; [...mode.children].forEach(x => x.setAttribute('aria-pressed', x === b)); document.body.classList.toggle('plat', b === mode.lastElementChild); };
let T;
try { T = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js'); start(); } catch (e) { console.error(e); msg.textContent = "La 3D n'a pas pu démarrer ici. Voici le village actuel."; mode.lastElementChild.click(); }

function start() {
  const canvas = $('#c'), view = $('#view');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(20, 1, 10, 400);
  const V = (x, y, z) => new T.Vector3(x, y, z), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // ---------- le kit : des volumes fondus en un seul objet par batiment
  const solid = new T.MeshStandardMaterial({ vertexColors: true, roughness: .85 });
  const glass = new T.MeshStandardMaterial({ color: '#8fc4dd', roughness: .25, emissive: '#ffb648', emissiveIntensity: 0 });
  class Kit {
    constructor() { this.list = []; this.panes = []; }
    put(g, color, x, y, z, r = [0, 0, 0], to = this.list) { if (g.index) g = g.toNonIndexed(); g.applyMatrix4(new T.Matrix4().compose(V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(...r)), V(1, 1, 1))); g.computeVertexNormals(); to.push([g, new T.Color(color)]); return this; }
    // boite posee sur y, aretes cassees pour accrocher la lumiere
    box(x, y, z, w, h, d, color, r, b = .04) { b = Math.min(b, w / 5, h / 5, d / 5); const s = new T.Shape(); s.moveTo(-w / 2 + b, -h / 2 + b); s.lineTo(w / 2 - b, -h / 2 + b); s.lineTo(w / 2 - b, h / 2 - b); s.lineTo(-w / 2 + b, h / 2 - b); s.closePath();
      const g = new T.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSegments: 1, bevelSize: b, bevelThickness: b, steps: 1 }); g.translate(0, 0, -d / 2 + b); return this.put(g, color, x, y + h / 2, z, r); }
    cyl(x, y, z, r1, r2, h, color, n = 14, r) { return this.put(new T.CylinderGeometry(r1, r2, h, n), color, x, y + h / 2, z, r); }
    ball(x, y, z, r, color, n = 1) { return this.put(new T.IcosahedronGeometry(r, n), color, x, y, z); }
    pane(x, y, z, w, h, side) { const t = .06; return this.put(new T.BoxGeometry(side ? t : w, h, side ? w : t), '#fff', x, y + h / 2, z, [0, 0, 0], this.panes); }
    // toit a deux pentes avec ses rangs de tuiles
    roof(x, y, z, w, d, h, color) { const c = new T.Color(color), n = 5, over = .35, a = Math.atan2(h, d / 2 + over), len = Math.hypot(h, d / 2 + over);
      const s = new T.Shape(); s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(0, h * .96); s.closePath(); const gable = new T.ExtrudeGeometry(s, { depth: w - .1, bevelEnabled: false }); gable.translate(0, 0, -(w - .1) / 2); gable.rotateY(Math.PI / 2); this.put(gable, '#f4efe4', x, y, z);
      for (const k of [1, -1]) for (let i = 0; i < n; i++) { const f = (i + .5) / n; this.box(x, y + h * (1 - f) - .02, z + k * (d / 2 + over) * f, w + .5, .12, len / n + .1, c.clone().multiplyScalar(i % 2 ? 1 : .88), [k * (a + .06), 0, 0], .03); }
      return this.box(x, y + h - .02, z, w + .6, .16, .3, c.clone().multiplyScalar(.8)); }
    done(name) { const o = new T.Group(); for (const [list, mat, tint] of [[this.list, solid, true], [this.panes, glass, false]]) { if (!list.length) continue; const n = list.reduce((s, [g]) => s + g.attributes.position.count, 0), P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let i = 0;
        for (const [g, c] of list) { P.set(g.attributes.position.array, i * 3); N.set(g.attributes.normal.array, i * 3); for (let k = 0; k < g.attributes.position.count; k++) C.set([c.r, c.g, c.b], (i + k) * 3); i += g.attributes.position.count; g.dispose(); }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); if (tint) g.setAttribute('color', new T.BufferAttribute(C, 3)); const m = new T.Mesh(g, mat); m.castShadow = m.receiveShadow = true; o.add(m); }
      o.name = name || ''; scene.add(o); return o; }
  }
  const WALL = '#f6f1e7', TRIM = '#3b4654', WOOD = '#b5793f';
  const spots = [], lamps = [];
  const spot = (name, text, o, y) => { o.userData.spot = spots.length; const box = new T.Box3().setFromObject(o), c = box.getCenter(V(0, 0, 0)); spots.push({ name, text, o, at: V(c.x, y, c.z) }); };

  // ---------- le socle
  { const k = new Kit(); k.box(0, -1.5, 1.2, 22.6, 1.1, 26.6, '#8a6242', [0, 0, 0], .2).box(0, -.5, 1.2, 22, .5, 26, '#8fc26a', [0, 0, 0], .16);
    k.box(0, -.02, 3, 22, .06, 2.6, '#6c7480', [0, 0, 0], .01); for (let x = -10; x <= 10; x += 2) k.box(x, .02, 3, .9, .04, .12, '#f3f4f6', [0, 0, 0], .01);
    for (const z of [1.5, 4.5]) k.box(0, 0, z, 22, .12, .4, '#d9d3c5', [0, 0, 0], .03);
    for (const [x, z, w, d] of [[-1.5, -2.2, 1.5, 7], [-7, 5.1, 1.3, .9], [0, 5.1, 1.3, .9], [6.6, 5.1, 1.3, .9], [-7, .9, 1.3, .9]]) k.box(x, -.01, z, w, .07, d, '#e4d3b0', [0, 0, 0], .01);
    k.box(-1.5, 0, -1.7, 4.6, .09, 3.4, '#e9dcc0', [0, 0, 0], .03);
    for (const [x, z, w, d] of [[5.6, -7.2, 6.4, 5.4], [6.4, -1, 5, 3.6]]) k.box(x, -.01, z, w, .05, d, '#c9a473', [0, 0, 0], .01);
    const tree = (x, z, s = 1, pine) => { k.cyl(x, 0, z, .1 * s, .15 * s, .8 * s, '#7a5233', 7); if (pine) for (let i = 0; i < 3; i++) k.cyl(x, (.6 + i * .65) * s, z, .02, (.85 - i * .2) * s, .95 * s, ['#2f7d4a', '#37905a', '#43a368'][i], 8); else { k.ball(x, 1.35 * s, z, .75 * s, '#4fa055'); k.ball(x + .4 * s, 1.1 * s, z + .25 * s, .48 * s, '#61b466'); k.ball(x - .35 * s, 1.75 * s, z + .1 * s, .42 * s, '#72c274'); } };
    [[-10, -10.4, 1.1, 1], [-4.5, -10.6, 1], [1.6, -10.5, .9, 1], [-10.3, -4.4, .9], [-3.9, -4.6, .8], [10.2, -10.6, 1, 1], [2.4, .4, .75], [-10.3, .4, .8, 1], [-3.5, 6.2, .8], [3.3, 7.2, .9], [10.2, 8.6, .9, 1], [-10.2, 9, .9], [5.4, 11.8, 1], [7.4, 12.8, .9, 1], [9.4, 11.4, 1.05], [3.6, 12.9, .7]].forEach(a => tree(...a));
    for (let x = -9.8; x < 1.8; x += .62) k.ball(x, .22, 13.6, .36, x % 1.2 > .5 ? '#4a9a52' : '#5aab60', 0);
    for (let i = 0; i < 26; i++) { const x = ((i * 7.31) % 20) - 10, z = ((i * 5.17) % 24) - 10.5; if (Math.abs(z - 3) > 2.2) k.ball(x, .07, z, .07, ['#ffd166', '#ff8fa3', '#fff'][i % 3], 0); }
    for (const [x, z] of [[-4, 1.3], [1.4, 1.3], [9.6, 1.3], [-9.7, 4.7], [-3.5, 4.7], [3.4, 4.7]]) { k.cyl(x, 0, z, .05, .08, 2.1, TRIM, 8).box(x, 2.05, z, .34, .1, .34, TRIM).box(x, 1.82, z, .24, .24, .24, '#ffe6ad'); lamps.push([x, z]); }
    k.done(); }

  // ---------- les batiments
  function house(x, z, w, d, h, color, o = {}) { const k = new Kit(), f = z + d / 2; k.box(x, 0, z, w + .25, .22, d + .25, '#a7a49b').box(x, .2, z, w, h, d, WALL);
    for (const s of [-1, 1]) for (const q of [-1, 1]) k.box(x + s * (w / 2 - .05), .2, z + q * (d / 2 - .05), .2, h, .2, '#e3dac8');
    k.roof(x, h + .2, z, w, d, o.rise || 1.5, color); const n = o.win || 2;
    const win = (px, y) => { k.box(px, y - .07, f + .03, .84, .92, .09, '#fff').pane(px, y, f + .07, .66, .76).box(px, y, f + .11, .05, .76, .04, '#fff').box(px, y - .16, f + .12, .94, .1, .2, '#d8cdb8'); };
    for (let l = 0; l < (o.levels || 1); l++) for (let i = 0; i < n; i++) { const px = x - w / 2 + w * (i + .5) / n; if (!o.shutter && !(l === 0 && Math.abs(px - x) < .6)) win(px, .85 + l * 1.55); }
    for (let l = 0; l < (o.levels || 1); l++) for (const q of [-.25, .25]) k.box(x + w / 2 + .03, .78 + l * 1.55, z + q * d, .09, .92, .84, '#fff').pane(x + w / 2 + .07, .85 + l * 1.55, z + q * d, .66, .76, true);
    if (o.shutter) { k.box(x, .2, f + .03, w * .62, h * .78, .1, '#cfd6dc'); for (let i = 0; i < 6; i++) k.box(x, .3 + i * h * .125, f + .09, w * .6, .05, .05, '#a9b3bc', [0, 0, 0], .01); }
    else k.box(x, .2, f + .03, .86, 1.5, .1, '#fff').box(x, .2, f + .08, .68, 1.38, .08, o.door || TRIM).ball(x + .22, .85, f + .15, .05, '#ffd166').box(x, 1.72, f + .36, 1.25, .1, .75, color, [.18, 0, 0]).box(x, 0, f + .35, 1.1, .12, .5, '#c9c2b3');
    if (o.chimney) k.box(x + w * .28, h + .7, z - d * .2, .42, 1.25, .42, '#b0654c').box(x + w * .28, h + 1.9, z - d * .2, .54, .12, .54, '#8f4e3a');
    o.more?.(k, f); return k.done(); }
  spot('Bureau', 'Tes tâches et tes alertes du jour.', house(-1.5, -7.4, 4.6, 3.2, 3.2, '#f59e0b', { levels: 2, win: 3, chimney: true, rise: 1.6, more: (k, f) => { k.cyl(-1.5, 3.55, f + .22, .42, .42, .1, '#fff', 20, [Math.PI / 2, 0, 0]).box(-1.5, 3.55, f + .3, .05, .28, .04, TRIM).box(-1.4, 3.55, f + .3, .22, .05, .04, TRIM); } }), 6.4);
  spot('Trophées', 'Ce que ton équipe a gagné.', house(-7.4, -7.4, 3.8, 3, 1.9, '#e11d48', { rise: 1.4, more: (k, f) => { k.cyl(-9.7, 0, f, .05, .07, 3.4, '#e5e7eb', 8).box(-9.2, 2.7, f, .95, .6, .05, '#e11d48'); k.cyl(-7.4, 3.5, -7.4, .28, .36, .2, TRIM).cyl(-7.4, 3.7, -7.4, .07, .1, .3, '#f5b31b', 8).cyl(-7.4, 4, -7.4, .42, .2, .55, '#ffc93c'); for (const s of [-1, 1]) k.put(new T.TorusGeometry(.17, .05, 6, 12), '#ffc93c', -7.4 + s * .42, 4.3, -7.4); } }), 5.2);
  spot('Planning', 'Qui va où, cette semaine.', house(-7.4, -1.4, 3.9, 3, 1.9, '#6366f1', { rise: 1.4, more: (k, f) => { k.box(-4.6, 0, f + .3, .1, 1.9, .1, TRIM).box(-4.6, 1.1, f + .36, 1.15, 1.1, .1, '#fff').box(-4.6, 1.95, f + .4, 1.15, .28, .1, '#6366f1'); for (let i = 0; i < 9; i++) k.box(-4.95 + (i % 3) * .35, 1.2 + (i / 3 | 0) * .22, f + .43, .2, .13, .04, i === 4 ? '#f59e0b' : '#c7d2fe', [0, 0, 0], .01); } }), 4.4);
  spot('Messages', 'Le panneau que toute l’équipe lit.', (() => { const k = new Kit(); for (const s of [-1, 1]) k.box(-1.5 + s * .9, 0, -2.4, .12, 1.9, .12, WOOD); return k.box(-1.5, .75, -2.4, 2.3, 1.25, .12, '#f8fafc').box(-1.5, 1.98, -2.4, 2.6, .14, .5, '#0e7490', [.15, 0, 0]).box(-2.1, 1.3, -2.32, .7, .45, .05, '#ffd166').box(-1.1, 1.35, -2.32, .85, .1, .05, '#64748b').box(-1.1, 1.1, -2.32, .85, .1, .05, '#94a3b8').box(-2.1, .95, -2.32, .7, .2, .05, '#38bdf8').done(); })(), 3);
  spot('Dépôt', 'Le matériel à commander et en stock.', house(-7.2, 7.4, 4, 3, 2.1, '#0d9488', { shutter: true, rise: 1.3, more: (k, f) => { for (let i = 0; i < 5; i++) k.box(-4.5, .16 + i * .15, f - .5, 1.05, .11, 1.5, i % 2 ? '#d9a566' : '#c48d4f', [0, 0, 0], .02); k.box(-4.5, 0, f - .5, 1.1, .14, 1.55, '#8a5a31'); for (let i = 0; i < 3; i++) k.box(-9.2 + i * .02, .02 + i * .36, f + .7, .85 - i * .1, .34, .6, ['#e7e5e4', '#cbd5e1', '#e7e5e4'][i]); } }), 4.5);
  spot('Atelier', 'Tes outils : rangés, sortis, en panne.', house(0, 7.4, 3.6, 3, 1.9, '#64748b', { rise: 1.3, chimney: true, more: (k, f) => { k.box(2.5, .55, f + .2, 1.3, .1, .6, WOOD); for (const a of [-.5, .5]) for (const b of [-.2, .2]) k.box(2.5 + a, 0, f + .2 + b, .08, .58, .08, '#8a5a31'); k.box(2.3, .65, f + .2, .4, .2, .26, '#f59e0b').cyl(2.85, .65, f + .2, .12, .1, .24, '#38bdf8', 10); } }), 4.3);
  spot('Équipe', 'Qui est là aujourd’hui.', house(7, 7.4, 3.8, 3, 1.9, '#0ea5e9', { rise: 1.4, door: '#0369a1', more: (k, f) => { k.box(4.7, .35, f + .3, 1.2, .09, .4, WOOD).box(4.7, .5, f + .12, 1.2, .35, .07, WOOD); for (const s of [-1, 1]) k.box(4.7 + s * .45, 0, f + .3, .09, .36, .36, TRIM); } }), 4.4);
  { let g; const k = new Kit(); [['#14b8a6', -8.6], ['#f97316', -6.1], ['#a855f7', -3.6], ['#ef4444', -1.1]].forEach(([c, x]) => { const z = 11.8; k.box(x, 0, z, 1.5, 1.05, 1.3, WALL); k.roof(x, 1.05, z, 1.5, 1.3, .75, c); k.box(x - .3, 0, z + .66, .34, .72, .07, TRIM).pane(x + .34, .35, z + .68, .38, .38).pane(x + .78, .4, z, .4, .38, true); }); g = k.done(); spot('Chantiers livrés', 'Chaque chantier fini devient une maison.', g, 2.9); }

  // ---------- les chantiers : un etage par tranche, qui sort de terre
  const H = 1.02, FLOORS = 6;
  function site(x, z, w, d, name, text) {
    const floors = [], group = new T.Group(); scene.add(group);
    for (let i = 0; i < FLOORS; i++) { const k = new Kit(), f = d / 2; k.box(0, 0, 0, w + .16, .14, d + .16, '#c3c0b8').box(0, .14, 0, w, H - .14, d, i % 2 ? '#fbf6ec' : '#f2e9d9'); for (const a of [-.32, 0, .32]) k.box(a * w, .3, f + .02, .62, .56, .07, '#fff').pane(a * w, .34, f + .05, .5, .48); for (const a of [-.25, .25]) k.box(w / 2 + .02, .3, a * d, .07, .56, .62, '#fff').pane(w / 2 + .05, .34, a * d, .5, .48, true); if (i) k.box(0, .12, f + .22, w * .34, .1, .42, '#c3c0b8').box(0, .2, f + .42, w * .34, .28, .04, TRIM); const o = k.done(); group.add(o); floors.push(o); }
    const t = new Kit(); t.box(0, 0, 0, w + .4, .18, d + .4, '#94a3b8').box(0, .18, 0, w + .1, .3, d + .1, WALL).box(-w * .2, .4, -.2, .8, .6, .8, '#cbd5e1').cyl(w * .25, .4, .2, .06, .06, 1.3, '#e5e7eb', 6).box(w * .25 + .42, 1.25, .2, .8, .45, .04, '#10b981'); const top = t.done(); group.add(top);
    const s = new Kit(), R = w / 2 + .42, D = d / 2 + .42; for (const [a, b] of [[-R, D], [0, D], [R, D], [R, 0], [R, -D], [-R, -D]]) s.cyl(a, 0, b, .035, .035, FLOORS * H + .5, '#f2b134', 6); for (let i = 1; i <= FLOORS; i++) s.box(0, i * H - .1, D, R * 2, .05, .36, '#c48d4f', [0, 0, 0], .01).box(R, i * H - .1, 0, .36, .05, D * 2, '#c48d4f', [0, 0, 0], .01).box(0, i * H + .35, D + .14, R * 2, .04, .04, '#f2b134', [0, 0, 0], .01); const scaf = s.done(); group.add(scaf);
    const clip = new T.Plane(V(0, -1, 0), 99); scaf.children[0].material = solid.clone(); scaf.children[0].material.clippingPlanes = [clip]; scaf.children[0].material.clipShadows = true;
    const base = new Kit(); base.box(0, 0, 0, w + .5, .16, d + .5, '#a8a59c'); group.add(base.done()); group.position.set(x, 0, z);
    let now = 0, tag = null; const set = v => { now = v; const n = v * FLOORS / 100; if (tag) tag.at.y = Math.max(n, 1) * H + (v >= 99.5 ? 1.9 : 1.1); floors.forEach((o, i) => { const s = clamp(n - i, 0, 1); o.visible = s > .01; o.position.y = .14 + i * H; o.scale.y = Math.max(.01, s); }); top.visible = v >= 99.5; top.position.y = .14 + FLOORS * H; clip.constant = v >= 99.5 ? -1 : .14 + Math.ceil(Math.max(n, .3)) * H + .5; };
    spot(name, text, group, 0); const sp = spots.at(-1); sp.at.set(x, 1.6, z); tag = sp; return { set, get now() { return now; } }; }
  renderer.localClippingEnabled = true;
  const villa = site(5.2, -7.6, 3.3, 2.6, 'Villa Martin', 'Fais glisser le curseur : l’immeuble monte.'), sud = site(6.8, -1.2, 2.7, 2, 'Bureaux Sud', 'Un étage posé, le deuxième commence.'); sud.set(24);

  // ---------- ce qui bouge : grue, fourgon, compagnons
  const crane = new T.Group(); scene.add(crane); crane.position.set(8.9, 0, -8.6);
  { const k = new Kit(); k.box(0, 0, 0, 1.3, .3, 1.3, '#9ca3af'); for (const a of [-.2, .2]) for (const b of [-.2, .2]) k.box(a, .3, b, .09, 8.6, .09, '#fbbf24', [0, 0, 0], .01); for (let i = 0; i < 12; i++) k.box(0, .6 + i * .7, .2, .5, .06, .06, '#f59e0b', [0, 0, i % 2 ? .7 : -.7], .01).box(.2, .6 + i * .7, 0, .06, .06, .5, '#f59e0b', [i % 2 ? .7 : -.7, 0, 0], .01); crane.add(k.done()); }
  const jib = new T.Group(); crane.add(jib); jib.position.y = 8.9;
  { const k = new Kit(); k.box(-2.1, .1, 0, 6.6, .14, .3, '#fbbf24').box(1.9, -.35, 0, .9, .6, .55, '#6b7280').box(.1, -.45, .35, .6, .62, .5, '#f8fafc').box(0, .2, 0, .14, 1.1, .14, '#f59e0b').box(-1.9, .72, 0, 3.9, .04, .04, '#57534e', [0, 0, .28], .01); jib.add(k.done()); }
  const load = new T.Group(); jib.add(load); { const k = new Kit(); k.box(0, -1.6, 0, .03, 1.7, .03, '#57534e', [0, 0, 0], .001).box(0, -2, 0, 1, .4, .6, '#d9a566'); load.add(k.done()); } load.position.x = -3.6;
  const van = (() => { const k = new Kit(); k.box(-.35, .28, 0, 1.9, 1.05, 1, '#fff', [0, 0, 0], .1).box(.95, .28, 0, .8, .68, .96, '#fff', [0, 0, 0], .12).box(.75, .88, 0, .5, .36, .86, '#7fb3cc', [0, 0, 0], .06).box(-.35, .62, 0, 1.92, .2, 1.02, '#f59e0b').box(1.36, .42, 0, .05, .16, .8, '#ffe6ad').box(-.4, 1.33, .2, 1.5, .07, .07, WOOD).box(-.4, 1.33, -.2, 1.5, .07, .07, WOOD); for (const a of [-.85, .9]) for (const b of [-.48, .48]) k.cyl(a, .16, b, .25, .25, .14, '#1f2937', 14, [Math.PI / 2, 0, 0]); return k.done(); })();
  const folk = [['#f97316', '#ffd166', 1.1, -4.3], ['#38bdf8', '#fff', 4.2, -4.6], ['#a3e635', '#ffd166', -3.4, 5.4], ['#fb7185', '#fff', 4.6, .6]].map(([c, hat, x, z]) => { const k = new Kit(); k.cyl(-.09, 0, 0, .07, .07, .32, '#334155', 7).cyl(.09, 0, 0, .07, .07, .32, '#334155', 7).cyl(0, .3, 0, .15, .2, .42, c, 10).ball(0, .84, 0, .15, '#f0c29b').cyl(0, .9, 0, .1, .18, .12, hat, 10); const o = k.done(); o.position.set(x, .04, z); return { o, x, z }; });

  // ---------- lumiere : le meme village du matin a la nuit
  const sun = new T.DirectionalLight('#fff', 3), sky = new T.HemisphereLight('#fff', '#8aa06a', 1); scene.add(sun, sun.target, sky); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 70 }); sun.target.position.set(0, 0, 1);
  // des halos peints au sol plutot que de vraies lampes : presque gratuits pour le telephone
  const dot = document.createElement('canvas'); dot.width = dot.height = 128; { const g = dot.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.35, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }
  const halo = new T.MeshBasicMaterial({ map: new T.CanvasTexture(dot), color: '#ffb74a', transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0, toneMapped: false });
  const halos = new T.InstancedMesh(new T.PlaneGeometry(1, 1), halo, 20); { const pools = [...lamps.map(([x, z]) => [x, z, 5]), [-1.5, -5, 5], [-7.4, -5, 4.4], [-7.4, .9, 4.4], [-7.2, 9.6, 4], [0, 9.6, 4.4], [7, 9.6, 4.4], [-4.8, 13, 6], [5.2, -5.4, 5], [6.8, .8, 4]]; halos.count = pools.length; pools.forEach(([x, z, s], i) => halos.setMatrixAt(i, new T.Matrix4().compose(V(x, .14, z), new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, 0)), V(s, s, 1)))); } scene.add(halos);
  const HOURS = { Matin: [[-17, 11, 9], '#ffd9a8', 3.3, '#dcecff', 1.25, '#f6dcc4', .12, .1], Midi: [[-7, 24, 9], '#fff6e4', 3.7, '#e6f3ff', 1.5, '#cfe6ee', 0, 0], Soir: [[16, 7.5, 7], '#ff9a52', 3.6, '#c3a8e0', 1.0, '#f2a977', 1.5, .4], Nuit: [[-9, 17, 11], '#9db8ff', .95, '#5b74c4', .62, '#16233f', 2.6, .85] };
  const now = { pos: V(0, 0, 0), sun: new T.Color(), sky: new T.Color(), bg: new T.Color(), si: 0, hi: 0, win: 0, halo: 0 }; let goal = HOURS.Soir, prog = { now: 0, to: 55 };
  const shine = k => { const [p, c, si, h, hi, bg, w, ha] = goal, m = (a, b) => a + (b - a) * k; now.pos.lerp(V(...p), k); now.sun.lerp(new T.Color(c), k); now.sky.lerp(new T.Color(h), k); now.bg.lerp(new T.Color(bg), k); now.si = m(now.si, si); now.hi = m(now.hi, hi); now.win = m(now.win, w); now.halo = m(now.halo, ha);
    sun.position.copy(now.pos); sun.color.copy(now.sun); sun.intensity = now.si; sky.color.copy(now.sky); sky.intensity = now.hi; renderer.setClearColor(now.bg); glass.emissiveIntensity = now.win; halo.opacity = now.halo; };

  // ---------- camera : glisser tourne, pincer zoome
  const eye = { yaw: .56, pitch: .66, zoom: 1 }; let size = [1, 1], dirty = 3, chosen = -1, px = Math.min(devicePixelRatio, 2);
  const tags = $('#tags'); tags.innerHTML = spots.map((s, i) => `<button type="button" data-i="${i}" aria-pressed="false"><span>${s.name}</span></button>`).join('');
  const pick = i => { chosen = i === chosen ? -1 : i; [...tags.children].forEach((b, k) => b.setAttribute('aria-pressed', k === chosen)); msg.textContent = chosen < 0 ? '' : `${spots[i].name} : ${spots[i].text}`; dirty = 2; };
  tags.onclick = e => { const b = e.target.closest('button'); if (b) pick(+b.dataset.i); };
  // le village entier tient dans la vue : on recule et on recentre jusqu'a ce que le socle, les toits et la grue y soient
  const edge = [V(-9.5, 5, -7), V(0, 6, -8.5), V(3.4, 10.8, -7), V(11.4, 10.4, -9.4)]; for (const x of [-11.3, 11.3]) for (const z of [-12.1, 14.5]) edge.push(V(x, -1.5, z), V(x, 0, z)); const mid = V(0, .6, 0); let reach = 70;
  const aim = (c, r) => { cam.position.set(Math.sin(eye.yaw) * Math.cos(eye.pitch), Math.sin(eye.pitch), Math.cos(eye.yaw) * Math.cos(eye.pitch)).multiplyScalar(r).add(c); cam.lookAt(c); cam.updateMatrixWorld(); };
  function look() { const [w, h] = size; cam.aspect = w / h; cam.updateProjectionMatrix();
    for (let i = 0; i < 6; i++) { aim(mid, reach); const q = edge.map(p => p.clone().project(cam)), x0 = Math.min(...q.map(p => p.x)), x1 = Math.max(...q.map(p => p.x)), y0 = Math.min(...q.map(p => p.y)), y1 = Math.max(...q.map(p => p.y)), low = 2 * 26 / h, t = Math.tan(cam.fov * Math.PI / 360) * reach;
      mid.addScaledVector(V(1, 0, 0).applyQuaternion(cam.quaternion), (x0 + x1) / 2 * t * cam.aspect).addScaledVector(V(0, 1, 0).applyQuaternion(cam.quaternion), ((y0 + y1) / 2 - low / 2) * t); reach *= Math.max((x1 - x0) / 1.94, (y1 - y0) / (1.9 - low)); }
    aim(mid, reach / eye.zoom);
    const used = []; spots.map((s, i) => [s.at.clone().project(cam), i]).sort((a, b) => (b[1] === chosen) - (a[1] === chosen) || a[0].z - b[0].z).forEach(([v, i]) => { const b = tags.children[i], bw = b.offsetWidth, x = (v.x + 1) / 2 * w - bw / 2, y = (1 - v.y) / 2 * h - 22, hit = x < 2 || x + bw > w - 2 || y < 0 || y > h - 56 || used.some(u => x < u[0] + u[2] && u[0] < x + bw && Math.abs(y - u[1]) < 32); b.style.visibility = hit ? 'hidden' : ''; if (!hit) { used.push([x, y, bw]); b.style.transform = `translate(${x}px,${y}px)`; } }); }
  let turned = false; const resize = () => { size = [view.clientWidth || 1, view.clientHeight || 1]; if (!turned && size[0] < size[1]) { eye.yaw = .34; eye.pitch = .8; } turned = true; renderer.setPixelRatio(px); renderer.setSize(...size, false); dirty = 3; }; const ro = new ResizeObserver(resize); ro.observe(view);
  const fingers = new Map(); let moved = 0, gap = 0; const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 1) moved = 0; else if (fingers.size === 2) { gap = spread(); moved = 99; } };
  canvas.onpointermove = e => { const f = fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f[0], dy = e.clientY - f[1]; fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 1) { moved += Math.abs(dx) + Math.abs(dy); if (moved > 6) { eye.yaw -= dx * .007; eye.pitch = clamp(eye.pitch + dy * .005, .28, 1.25); } } else if (fingers.size === 2) { const g = spread(); eye.zoom = clamp(eye.zoom * g / gap, .8, 3); gap = g; } dirty = 2; };
  const ray = new T.Raycaster(), up = e => { const tap = fingers.delete(e.pointerId) && moved < 7 && e.type === 'pointerup'; if (!tap) return; const r = canvas.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); let o = ray.intersectObjects(spots.map(s => s.o), true).find(h => h.object.parent.visible)?.object; while (o && o.userData.spot == null) o = o.parent; if (o) pick(o.userData.spot); };
  canvas.onpointerup = canvas.onpointercancel = up;
  canvas.addEventListener('wheel', e => { e.preventDefault(); eye.zoom = clamp(eye.zoom * Math.exp(-e.deltaY * .0012), .8, 3); dirty = 2; }, { passive: false });
  canvas.onkeydown = e => { const k = e.key; if (k === 'ArrowLeft') eye.yaw -= .12; else if (k === 'ArrowRight') eye.yaw += .12; else if (k === 'ArrowUp') eye.pitch = clamp(eye.pitch + .07, .28, 1.25); else if (k === 'ArrowDown') eye.pitch = clamp(eye.pitch - .07, .28, 1.25); else if (k === '+' || k === '=') eye.zoom = clamp(eye.zoom * 1.15, .8, 3); else if (k === '-') eye.zoom = clamp(eye.zoom / 1.15, .8, 3); else return; e.preventDefault(); dirty = 2; };

  // ---------- commandes
  const hours = $('#hours'); hours.innerHTML = Object.keys(HOURS).map(h => `<button type="button" aria-pressed="${HOURS[h] === goal}">${h}</button>`).join(''); let fade = 0;
  hours.onclick = e => { const b = e.target.closest('button'); if (!b) return; goal = HOURS[b.textContent]; [...hours.children].forEach(x => x.setAttribute('aria-pressed', x === b)); fade = 1.6; };
  const range = $('#p'), words = () => { const v = +range.value, f = Math.floor(v * FLOORS / 100 + 1e-6), s = v >= 100 ? 'terminé' : `étage ${f} sur ${FLOORS} · ${v} %`; $('#o').textContent = s; range.style.setProperty('--v', v + '%'); range.setAttribute('aria-valuetext', s); prog.to = v; }; range.oninput = words; words();

  // ---------- boucle : 30 images par seconde, rien quand la page est cachee ; baisse la finesse si le telephone peine
  shine(1); if (calm) { prog.now = prog.to; villa.set(prog.now); } let last = 0, clock = 0, slow = 0, seen = 0;
  function frame(t) { requestAnimationFrame(frame); if (document.hidden || document.body.classList.contains('plat') || t - last < 30) return; const dt = Math.min(.1, (t - last) / 1000); if (last && seen > 20) { slow = slow * .95 + (t - last) * .05; if (slow > 55 && px > 1) { px = Math.max(1, px - .5); slow = 33; seen = 0; resize(); } } last = t; seen++;
    if (fade > 0) { shine(calm ? 1 : 1 - Math.exp(-dt * 4)); fade = calm ? 0 : fade - dt; dirty = 2; if (fade <= 0) shine(1); }
    if (Math.abs(prog.to - prog.now) > .05) { prog.now += calm ? prog.to - prog.now : (prog.to - prog.now) * (1 - Math.exp(-dt * 5)); if (Math.abs(prog.to - prog.now) <= .3) prog.now = prog.to; villa.set(prog.now); crane.visible = prog.now < 99.5; dirty = 2; }
    if (!calm) { clock += dt; jib.rotation.y = -.35 + Math.sin(clock * .22) * .55; load.position.x = -3.3 + Math.sin(clock * .37) * .9; van.position.set(((clock * 1.3 + 9) % 25) - 12.5, .05, 3.62); van.visible = Math.abs(van.position.x) < 10; folk.forEach((f, i) => { const a = clock * .6 + i * 2; f.o.position.set(f.x + Math.sin(a) * .7, .04 + Math.abs(Math.sin(clock * 6 + i)) * .05, f.z); f.o.rotation.y = Math.cos(a) > 0 ? 1.5 : -1.5; }); dirty = Math.max(dirty, 1); } else if (!van.position.z) van.position.set(-2, .05, 3.62);
    if (!dirty) return; if (dirty > 1) look(); dirty--; renderer.render(scene, cam); if (seen < 3) msg.textContent = ''; window.__v = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, px, slow, eye, size }; }
  requestAnimationFrame(frame);
}
