// Screenshots der Demo-Zustaende (1080 px breit: 360 CSS-px x DPR 3)
// node render/tools/demo_shots.js <anim_v3-Ordner>
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const dir = path.resolve(process.argv[2]); const url = 'file://' + dir + '/demo.html';
  const b = await chromium.launch(); const errs = [];
  async function page() {
    const p = await b.newPage({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 3 });
    p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(url); await p.waitForTimeout(500); return p;
  }
  const shot = async (p, name, full) => { await p.screenshot({ path: path.join(dir, 'screens', name), fullPage: !!full }); console.log(name); };
  require('fs').mkdirSync(path.join(dir, 'screens'), { recursive: true });
  let p = await page();
  await shot(p, '1_liste.png', false);
  // Liste: zweite Karte laeuft (nur eine gleichzeitig)
  await p.evaluate(() => { var st = document.querySelectorAll('.stageB'); st[0].click(); st[1].click(); });
  await p.waitForTimeout(1300);
  await shot(p, '1b_liste_laeuft.png', false);
  await p.evaluate(() => demo.tab('heute')); await p.waitForTimeout(200);
  await shot(p, '2_karte_heute.png', true);
  await p.evaluate(() => demo.tab('detail')); await p.waitForTimeout(200);
  await shot(p, '3_detail.png', true);
  // Fehler an (Beinpresse, Knie fallen nach innen), Phase "gebeugt"
  await p.evaluate(() => { demo.open('beinpresse'); document.getElementById('dErr').click(); var d = demo.detail(); d.seek(d.tl.kfTime(1) + 0.05); });
  await p.waitForTimeout(200); await shot(p, '4_detail_fehler.png', true);
  // Beschwerde-Anpassung an (rom-90, "bis hier")
  await p.evaluate(() => { demo.open('beinpresse'); document.getElementById('dAnp').click(); var d = demo.detail(); d.seek(d.tl.kfTime(1) + 0.05); });
  await p.waitForTimeout(200); await shot(p, '5_detail_beschwerde.png', true);
  // Zeitlupe 1/4x, laeuft
  await p.evaluate(() => { demo.open('kh-bankdruecken'); document.querySelector('#dSpeed [data-s="0.25"]').click(); document.getElementById('dPlay').click(); });
  await p.waitForTimeout(1500); await shot(p, '6_detail_zeitlupe.png', true);
  await p.evaluate(() => demo.detail().pause());
  // Bewegung reduzieren -> Phasenstreifen
  await p.evaluate(() => { document.getElementById('tReduce').click(); demo.tab('detail'); demo.open('kh-rdl'); });
  await p.waitForTimeout(300); await shot(p, '7_detail_bewegung_reduziert.png', true);
  await p.evaluate(() => { demo.tab('liste'); document.querySelectorAll('.stageB')[5].click(); document.querySelectorAll('.stageB')[5].scrollIntoView(); });
  await p.waitForTimeout(300); await shot(p, '7b_liste_bewegung_reduziert.png', false);
  // Dunkel
  p = await page();
  await p.evaluate(() => { document.getElementById('tDark').click(); demo.tab('detail'); demo.open('latzug-breit'); });
  await p.waitForTimeout(300); await shot(p, '8_detail_dunkel.png', false);
  console.log('Fehler:', errs.length ? errs : 'keine');
  await b.close();
})();
