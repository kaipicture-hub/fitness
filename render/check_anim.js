// Prueft animierte SVGs in Chromium: Screenshots bei 0 %, 50 %, 100 % der Wiederholung.
// node tools/check_anim.js out/samples out/check   [ids...]
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
(async () => {
  const [dir, outDir, ...ids] = process.argv.slice(2);
  fs.mkdirSync(outDir, { recursive: true });
  const files = ids.length ? ids.map(i => i + '.svg') :
    fs.readdirSync(dir).filter(f => f.endsWith('.svg') && !/_(start|ende|muskeln|muskeln_kompakt)\.svg$/.test(f));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 480, height: 360 } });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  for (const f of files) {
    const url = 'file://' + path.resolve(dir, f);
    await page.goto(url);
    const info = await page.evaluate(() => {
      const anims = document.getAnimations();
      const dur = Math.max(0, ...anims.map(a => a.effect.getTiming().duration));
      return { n: anims.length, dur };
    });
    for (const pct of [0, 50, 100]) {
      await page.evaluate(([p, dur]) => {
        for (const a of document.getAnimations()) {
          a.pause();
          const d = a.effect.getTiming().duration;
          a.currentTime = Math.min(d - 0.5, d * p / 100) * (p === 100 ? 1 : 1);
        }
      }, [pct, info.dur]);
      await page.screenshot({ path: path.join(outDir, f.replace('.svg', `_${pct}.png`)) });
    }
    console.log(`${f}: ${info.n} Animationen, Dauer ${(info.dur / 1000).toFixed(2)} s`);
  }
  // Uebersichtsseite
  const idx = path.resolve(dir, 'index.html');
  if (fs.existsSync(idx)) {
    const p2 = await browser.newPage({ viewport: { width: 1320, height: 900 } });
    await p2.goto('file://' + idx);
    await p2.waitForTimeout(400);
    await p2.screenshot({ path: path.join(outDir, 'index_full.png'), fullPage: true });
  }
  if (errors.length) console.log('Konsolenfehler:', errors);
  await browser.close();
})();
