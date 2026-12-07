// GIF-Vorschau der Doppelbuehne je Uebung (nur zum Ansehen ausserhalb der App).
// node render/tools/make_gifs_v3.js <anim_v3-Ordner> [fps=20] [ids...]
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');
(async () => {
  const [dirArg, fpsArg, ...ids] = process.argv.slice(2); const dir = path.resolve(dirArg); const fps = Number(fpsArg || 20);
  const list = ids.length ? ids : ['liegestuetz', 'kh-bankdruecken', 'latzug-breit', 'kabel-rudern-sitzend', 'glute-bridge', 'kh-rdl', 'kh-seitheben', 'plank', 'beinpresse', 'crunch'];
  const b = await chromium.launch();
  for (const id of list) {
    const p = await b.newPage({ viewport: { width: 640, height: 900 }, deviceScaleFactor: 1 });
    await p.goto('file://' + dir + '/doppel.html#' + id); await p.waitForTimeout(200);
    const dur = await p.evaluate(() => window.dur); const n = Math.round(dur * fps);
    const box = await (await p.$('#w')).boundingBox();
    const tmp = fs.mkdtempSync('/tmp/gif3-');
    for (let i = 0; i < n; i++) {
      await p.evaluate(t => window.at(t), (i / n) * dur);
      await p.screenshot({ path: path.join(tmp, String(i).padStart(4, '0') + '.png'), clip: box });
    }
    const frames = fs.readdirSync(tmp).sort().map(f => path.join(tmp, f));
    const out = path.join(dir, id + '_doppel.gif');
    execFileSync('convert', ['-delay', String(Math.round(100 / fps)), '-loop', '0', ...frames, '+dither', '-fuzz', '1.5%', '-colors', '64', '-layers', 'Optimize', out]);
    frames.forEach(f => fs.unlinkSync(f)); fs.rmdirSync(tmp);
    console.log(id + '_doppel.gif', n, 'Frames', (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
    await p.close();
  }
  await b.close();
})();
