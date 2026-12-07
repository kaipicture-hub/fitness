// Automatischer Ueberlappungstest (DOM-Bounding-Box) fuer Liste, Karte A, Detail (Basis/Fehler/Anpassung) bei 390 und 1080 px.
// node render/tools/overlap_test.js <demo.html> [ausgabe.txt]
const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const url = 'file://' + require('path').resolve(process.argv[2]); const b = await chromium.launch(); const log = []; let bad = 0;
  const ids = ['liegestuetz','kh-bankdruecken','latzug-breit','kabel-rudern-sitzend','glute-bridge','kh-rdl','kh-seitheben','plank','beinpresse','crunch'];
  function inter(a, c) { const w = Math.min(a.x + a.width, c.x + c.width) - Math.max(a.x, c.x), h = Math.min(a.y + a.height, c.y + c.height) - Math.max(a.y, c.y); return w > 0.5 && h > 0.5; }
  for (const W of [390, 1080]) {
    const p = await b.newPage({ viewport: { width: W, height: 900 } }); await p.goto(url); await p.waitForTimeout(300);
    async function check(label, sel) {
      const r = await p.evaluate((sel) => {
        const out = []; document.querySelectorAll(sel).forEach((grp, gi) => {
          const items = Array.from(grp.querySelectorAll(':scope > .stageB, :scope > .stageS, :scope > .dstage, :scope > .vcol > .stageB, :scope > .vcol > .stageS')).filter(e => e.offsetParent);
          const rects = items.map(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, cls: e.className }; });
          // zusaetzlich: SVG-Inhalt (Figur) jeder Buehne muss innerhalb der Buehne liegen
          const inside = items.map(e => { const s = e.querySelector('svg'); if (!s) return true; const a = e.getBoundingClientRect(), c = s.getBoundingClientRect(); return c.x >= a.x - 1 && c.y >= a.y - 1 && c.right <= a.right + 1 && c.bottom <= a.bottom + 1; });
          out.push({ gi, rects, inside });
        }); return out; }, sel);
      r.forEach(g => { for (let i = 0; i < g.rects.length; i++) { if (!g.inside[i]) { bad++; log.push(`FEHLER ${W}px ${label}#${g.gi}: SVG ragt aus Buehne ${i}`); }
        for (let j = i + 1; j < g.rects.length; j++) if (inter(g.rects[i], g.rects[j])) { bad++; log.push(`FEHLER ${W}px ${label}#${g.gi}: Buehnen ${i}/${j} ueberlappen`); } } });
      log.push(`ok ${W}px ${label}: ${r.length} Gruppen, ${r.reduce((n, g) => n + g.rects.length, 0)} Buehnen geprueft`);
    }
    // Liste: je Karte Hauptbuehne + zweites Feld (+ Info-Spalte darf nicht ueberlappen)
    await p.evaluate(() => demo.tab('liste')); await p.waitForTimeout(100);
    const l = await p.evaluate(() => Array.from(document.querySelectorAll('#liste .rowbody')).map(rb => { const q = s => rb.querySelector(s).getBoundingClientRect();
      const m = q('.stageB'), s = q('.stageS'), i = q('.info'); const f = (a, c) => Math.min(a.right, c.right) - Math.max(a.left, c.left) > 0.5 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 0.5; return [f(m, s), f(m, i), f(s, i), m.width, s.width, m.height, s.height]; }));
    l.forEach((x, i) => { if (x[0] || x[1] || x[2]) { bad++; log.push(`FEHLER ${W}px Liste Karte ${i}: Ueberlappung Haupt/Zweit/Info ${x.slice(0,3)}`); } });
    log.push(`ok ${W}px Liste: ${l.length} Karten, Haupt ${l[0][3].toFixed(0)}x${l[0][5].toFixed(0)} px, zweites Feld ${l[0][4].toFixed(0)}x${l[0][6].toFixed(0)} px`);
    // Tippen tauscht -> danach erneut
    await p.evaluate(() => document.querySelectorAll('#liste .stageS').forEach(s => s.click()));
    const l2 = await p.evaluate(() => Array.from(document.querySelectorAll('#liste .rowbody')).map(rb => { const m = rb.querySelector('.stageB'), s = rb.querySelector('.stageS'); const a = m.getBoundingClientRect(), c = s.getBoundingClientRect(); const ov = Math.min(a.right, c.right) - Math.max(a.left, c.left) > 0.5 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 0.5; return [ov, m.querySelector('svg') && m.querySelector('.vtag').textContent]; }));
    l2.forEach((x, i) => { if (x[0]) { bad++; log.push(`FEHLER ${W}px Liste nach Tausch Karte ${i}`); } }); log.push(`ok ${W}px Liste nach Tausch (Hauptbuehne zeigt ${l2.map(x => x[1]).slice(0,3)}...)`);
    await p.evaluate(() => document.querySelectorAll('#liste .stageS').forEach(s => s.click()));
    await p.evaluate(() => demo.tab('heute')); await p.waitForTimeout(100); await check('Karte A', '#heute .dbl');
    for (const id of ids) {
      await p.evaluate((id) => { demo.tab('detail'); demo.open(id); }, id); await p.waitForTimeout(60);
      await check('Detail ' + id + ' Basis', '#detail .dbl');
      for (const [k, sel] of [['Fehler', '#dErr'], ['Anpassung', '#dAnp']]) {
        const ok = await p.evaluate((sel) => { const b = document.querySelector(sel); if (!b) return false; b.click(); return true; }, sel);
        if (!ok) continue; await p.waitForTimeout(60); await check('Detail ' + id + ' ' + k, '#detail .dbl');
        if (k === 'Fehler') { await p.evaluate(() => { const d = demo.detail(), e = window.FF_UEBUNGEN.find(x => document.querySelector('#detail h3').textContent === x.name), f = e.data.fehler[0]; const i = d.track.kf.findIndex(x => x.name === f.marker.kf[0]); d.seek(d.tl.kfTime(i) + 0.001); }); // Marker >= 24 px und Marker-Ansicht >= 45 % Breite
          const m = await p.evaluate(() => { const ds = Array.from(document.querySelectorAll('#detail .dstage')); const tot = document.querySelector('#detail .dbl').getBoundingClientRect().width;
            const e = window.FF_UEBUNGEN.find(x => document.querySelector('#detail h3').textContent === x.name); const mv = e.data.fehler[0].marker.views || [];
            const res = ds.map(s => { const vi = +s.dataset.vi, vid = e.data.views[vi].id; const sv = s.querySelector('svg'); const vb = e.data.views[vi].viewbox; const bb = sv.getBoundingClientRect(); const sc = Math.min(bb.width / vb[2], bb.height / vb[3]);
              const circ = sv.querySelectorAll('circle[stroke-dasharray]'); const d = circ.length ? 2 * +circ[0].getAttribute('r') * sc : null; return { vid, isM: mv.indexOf(vid) >= 0, share: s.getBoundingClientRect().width / tot, figW: Math.min(bb.width, bb.height * vb[2] / vb[3]) / tot, d }; });
            return res.filter(r => r.isM); });
          m.forEach(r => { const shareW = r.share; if (shareW < 0.45 - 1e-3 && r.figW < 0.45 - 1e-3) { bad++; log.push(`FEHLER ${W}px ${id}: Marker-Ansicht ${r.vid} nur ${(shareW*100).toFixed(0)} % breit`); }
            if (r.d !== null && r.d < 24 - 0.2) { bad++; log.push(`FEHLER ${W}px ${id}: Marker ${r.d.toFixed(1)} px < 24`); }
            else log.push(`ok ${W}px ${id}: Marker-Ansicht ${r.vid} Buehne ${(shareW*100).toFixed(0)} % / Figur ${(r.figW*100).toFixed(0)} % Breite, Marker ${r.d === null ? 'in diesem Kf nicht sichtbar' : r.d.toFixed(0) + ' px'}`); });
        }
        await p.evaluate((sel) => document.querySelector(sel).click(), sel);
      }
    }
    await p.close();
  }
  await b.close(); log.push(bad ? `ERGEBNIS: ${bad} Fehler` : 'ERGEBNIS: keine Ueberlappung, Marker/Breite ok');
  console.log(log.join('\n')); if (process.argv[3]) fs.writeFileSync(process.argv[3], log.join('\n') + '\n'); process.exit(bad ? 1 : 0);
})();
