// node shot.js <html> <out.png> [breite=1080] [dpr=1] [warte_ms=300]  -> ganzseitiger Screenshot
const { chromium } = require('playwright');
(async () => {
  const [html, out, w = '1080', dpr = '1', wait = '300'] = process.argv.slice(2);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: Number(w), height: 800 }, deviceScaleFactor: Number(dpr) });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + require('path').resolve(html));
  await p.waitForTimeout(Number(wait));
  await p.screenshot({ path: out, fullPage: true });
  if (errs.length) { console.log('FEHLER:', errs.join('\n')); process.exitCode = 1; }
  await b.close();
})();
