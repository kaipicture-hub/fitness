const ORDER=[['ziele','1 Ziele'],['equip','2 Equipment'],['beschw','3 Beschwerden'],['heute','Heute'],['train','Training'],['pause','Pause + PR'],['typen1','Typen Kraft'],['typen2','Typen Zeit'],['bib','Übungen'],['detail','Detail'],['plaene','Pläne'],['fort','Fortschritt'],['fasten','Fasten'],['einst','Einstellungen'],['fertig','Ende']];
const q=new URLSearchParams(location.search);let cur='heute',timer=null;
function setTheme(t){document.body.dataset.theme=t;document.documentElement.dataset.theme=t;document.querySelectorAll('[data-themebtn]').forEach(b=>b.classList.toggle('on',b.dataset.themebtn===t))}
function go(id){if(!S[id])return;cur=id;const s=S[id];document.getElementById('view').innerHTML=s.html()+(s.nav?nav(s.nav):'');document.getElementById('view').scrollTop=0;
 document.querySelectorAll('#gallery [data-go]').forEach(b=>b.classList.toggle('on',b.dataset.go===id));
 clearInterval(timer);if(id==='pause'){let r=72;timer=setInterval(()=>{const e=document.getElementById('rest');if(e&&r>0){r--;e.textContent=Math.floor(r/60)+':'+String(r%60).padStart(2,'0')}},1000)}
 if(location.protocol!=='file:'||true)try{history.replaceState(null,'','#'+id)}catch(e){}}
document.addEventListener('click',e=>{const t=e.target;let el;
 if(el=t.closest('[data-clip]')){playClip(el);return}
 if(el=t.closest('[data-step]')){const f=el.closest('.step').querySelector('[data-fld]');const raw=f.textContent.replace(',','.');const v=parseFloat(raw);if(!isNaN(v)&&/^[\d.,]+$/.test(f.textContent.trim())){const st=parseFloat(el.dataset.step);const n=Math.max(0,Math.round((v+st)*100)/100);f.textContent=String(n).replace('.',',')}return}
 if(el=t.closest('[data-rest]')){const e2=document.getElementById('rest');return}
 if(el=t.closest('[data-fold]')){const box=el.closest('.card,.pad').parentElement.querySelector('[data-stagebox]')||el.closest('.card').querySelector('[data-stagebox]');if(box){box.classList.toggle('hide');el.lastChild.textContent=box.classList.contains('hide')?' Bühne zeigen':' Bühne'}return}
 if(el=t.closest('[data-toggle]')){const on=el.classList.toggle('acc');el.innerHTML=on?'✓ Anpassung aktiv':'Anpassung nutzen';return}
 if(el=t.closest('[data-chip]')){const on=el.classList.toggle('on');return}
 if(el=t.closest('[data-sw]')){el.classList.toggle('on');return}
 if(el=t.closest('[data-card]')){el.style.border=el.style.border.includes('2px')?'':'2px solid var(--ink)';return}
 if(el=t.closest('[data-themebtn]')){setTheme(el.dataset.themebtn);return}
 if(el=t.closest('[data-rmbtn]')){document.body.dataset.rm=document.body.dataset.rm==='1'?'0':'1';el.classList.toggle('on');return}
 if(el=t.closest('[data-go]')){go(el.dataset.go);return}});
function boot(){const sh=q.get('shot')==='1';if(sh)document.body.classList.add('shot');
 const g=document.getElementById('gallery');g.innerHTML='<b>Mockup „Fit“</b>'+ORDER.map(([id,l])=>`<button data-go="${id}">${l}</button>`).join('')+'<span class="sp"></span><button data-themebtn="light">Hell</button><button data-themebtn="dark">Dunkel</button><button data-rmbtn="1">Bewegung reduzieren</button>';
 const th=q.get('theme')||(matchMedia('(prefers-color-scheme:dark)').matches&&!sh?'dark':'light');setTheme(th);
 if(q.get('rm')==='1')document.body.dataset.rm='1';
 document.getElementById('clockst').textContent='9:41';
 go(q.get('s')||location.hash.slice(1)||'heute')}
boot();
