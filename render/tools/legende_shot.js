const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:390,height:800},deviceScaleFactor:2});
await p.goto('file://'+require('path').resolve(process.argv[2]||'out/review/anim_v6/demo.html'));await p.waitForTimeout(300);
await p.evaluate(()=>{const e=FF_UEBUNGEN.find(x=>x.id==='plank');e.muscles={art:'dehnung',primary:['hueftrotatoren','gesaess'],secondary:['rotatorenmanschette-aussen','bauch-tief']};demo.tab('detail');demo.open('plank');});
await p.waitForTimeout(300);const c=(await p.$$('#detail .card'))[1];await c.screenshot({path:'out/review/anim_v6/muskelkarte/3_legende_dehnung_gedehnt_beteiligt.png'});await b.close();})();
