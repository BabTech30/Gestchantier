// Fabrique la video : chaque image est dessinee par video.html puis encodee par ffmpeg.
// Usage : node render.js            -> out/gestchantier-promo.mp4
//         node render.js stills     -> une image par scene (controle visuel)
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const path = require('path'); const fs = require('fs');
const FPS = 30, WORKERS = 4, OUT = path.join(__dirname, 'out');
const URL = 'file://' + path.join(__dirname, 'video.html');
const open = async b => { const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); await p.goto(URL);
  await p.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode())); }); return p; };
(async () => {
  const b = await chromium.launch();
  if (process.argv[2] === 'stills') {
    const p = await open(b); const sc = await p.evaluate(() => window.SCENES);
    for (const [i, s] of sc.entries()) { await p.evaluate(t => setTime(t), s.start + s.dur - 1.2);
      await p.screenshot({ path: path.join(OUT, `still-${String(i + 1).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 80 }); }
    await b.close(); return;
  }
  const p0 = await open(b); const total = Math.round(await p0.evaluate(() => window.TOTAL) * FPS); await p0.close();
  const per = Math.ceil(total / WORKERS); const parts = [];
  await Promise.all([...Array(WORKERS).keys()].map(async w => {
    const part = path.join(OUT, `part-${w}.mp4`); parts.push([w, part]);
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS), part], { stdio: ['pipe', 'inherit', 'inherit'] });
    const p = await open(b);
    for (let f = w * per; f < Math.min(total, (w + 1) * per); f++) {
      await p.evaluate(t => setTime(t), f / FPS);
      const buf = await p.screenshot({ type: 'jpeg', quality: 93 });
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    }
    ff.stdin.end(); await new Promise(r => ff.on('close', r));
  }));
  await b.close();
  const list = path.join(OUT, 'parts.txt');
  fs.writeFileSync(list, parts.sort((a, b) => a[0] - b[0]).map(x => `file '${x[1]}'`).join('\n'));
  const final = path.join(OUT, 'gestchantier-promo.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', final]);
  parts.forEach(x => fs.unlinkSync(x[1])); fs.unlinkSync(list);
  console.log('OK', final, total, 'images');
})();
