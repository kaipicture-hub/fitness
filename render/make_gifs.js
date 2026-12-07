// Erzeugt GIF-Vorschauen aus animierten SVG-Clipkarten (Frames per Chromium, Zusammenbau mit ImageMagick).
// node render/make_gifs.js <svg-dir> <out-dir> [fps=20] [ids...]
// Erwartet <svg-dir>/<id>.svg mit Attribut data-duration (Sekunden pro Wiederholung).
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');
(async () => {
  const [svgDir, outDir, fpsArg, ...ids] = process.argv.slice(2);
  const fps = Number(fpsArg || 20);
  fs.mkdirSync(outDir, { recursive: true });
  const list = ids.length ? ids : fs.readdirSync(svgDir).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4));
  const browser = await chromium.launch();
  for (const id of list) {
    const file = path.resolve(svgDir, id + '.svg');
    const page = await browser.newPage({ viewport: { width: 600, height: 900 } });
    await page.goto('file://' + file);
    const meta = await page.evaluate(() => {
      const r = document.documentElement;
      return { w: Number(r.getAttribute('width')), h: Number(r.getAttribute('height')),
               dur: Number(r.getAttribute('data-duration')) };
    });
    await page.setViewportSize({ width: meta.w, height: meta.h });
    const n = Math.round(meta.dur * fps);
    const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'gif-' + id + '-'));
    for (let i = 0; i < n; i++) {
      const t = (i / n) * meta.dur * 1000;
      await page.evaluate(t => {
        for (const a of document.getAnimations()) {
          a.pause();
          const d = a.effect.getTiming().duration;
          a.currentTime = t % d;
        }
      }, t);
      await page.screenshot({ path: path.join(tmp, String(i).padStart(4, '0') + '.png') });
    }
    await page.close();
    const frames = fs.readdirSync(tmp).sort().map(f => path.join(tmp, f));
    const out = path.join(outDir, id + '.gif');
    execFileSync('convert', ['-delay', String(Math.round(100 / fps)), '-loop', '0', ...frames,
      '+dither', '-fuzz', '1.5%', '-colors', '64', '-layers', 'Optimize', out]);
    for (const f of frames) fs.unlinkSync(f);
    fs.rmdirSync(tmp);
    console.log(`${id}.gif  ${n} Frames, ${fps} fps, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
  }
  await browser.close();
})();
