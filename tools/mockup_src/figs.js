/* ---------- Figuren-Engine (vereinfachter Nachbau des freigegebenen Clip-Stils; keine Renderer-Ausgabe) ---------- */
const ROLE={main:'var(--muscle-main)',sec:'var(--muscle-sec)',str:'url(#hatch)'};
const L=(a,b,t)=>a+(b-a)*t, ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const lerpPts=(A,B,t)=>A.map((p,i)=>[L(p[0],B[i][0],t),L(p[1],B[i][1],t)]);
const pl=pts=>pts.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
function limb(pts,w,c){return `<polyline points="${pl(pts)}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`}
function part(pts,f0,f1,w,col,seg=0){const a=pts[seg],b=pts[seg+1];const p=t=>[L(a[0],b[0],t),L(a[1],b[1],t)];return limb([p(f0),p(f1)],w,col)}
const FIG='var(--figure)',FS='var(--figure-shadow)',EQ='var(--equipment)',ACC='var(--accent-graphic)';
const arrow=(x1,y1,x2,y2)=>{const a=Math.atan2(y2-y1,x2-x1),h=6;return `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${ACC}" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M${x2} ${y2}l${-h*Math.cos(a-.5)} ${-h*Math.sin(a-.5)}M${x2} ${y2}l${-h*Math.cos(a+.5)} ${-h*Math.sin(a+.5)}" stroke="${ACC}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`};
/* Pose = {head:[x,y,r], body:[{pts,w,c,role?}]}; mus: Overlays {limb,seg,f0,f1,w,role} */
const EX={
 latzug:{name:'Latzug (breit)',views:{
  seite:{lbl:'Seite',phases:['Oben','Unten'],
   static:()=>`<rect x="150" y="6" width="10" height="140" rx="3" fill="${EQ}"/><rect x="98" y="4" width="62" height="7" rx="3" fill="${EQ}"/><circle cx="98" cy="8" r="6" fill="${EQ}"/><rect x="50" y="112" width="58" height="8" rx="3" fill="${EQ}"/><rect x="74" y="120" width="8" height="26" fill="${EQ}"/><rect x="96" y="92" width="36" height="9" rx="4" fill="${EQ}"/><line x1="40" y1="146" x2="190" y2="146" stroke="var(--border-strong)" stroke-width="2"/>`,
   A:{head:[68,42,10],b:[{p:[[72,108],[112,106],[114,144]],w:13,c:FS},{p:[[70,106],[108,104],[110,142]],w:13,c:FIG},{p:[[72,108],[68,62]],w:24,c:FIG},{p:[[68,62],[84,36],[96,13]],w:9,c:FIG}],mus:[{l:2,seg:0,f0:.15,f1:.75,w:14,r:'main',dx:-6},{l:3,seg:0,f0:.2,f1:.85,w:7,r:'sec'}]},
   B:{head:[70,42,10],b:[{p:[[72,108],[112,106],[114,144]],w:13,c:FS},{p:[[70,106],[108,104],[110,142]],w:13,c:FIG},{p:[[72,108],[68,62]],w:24,c:FIG},{p:[[68,64],[58,88],[88,68]],w:9,c:FIG}],mus:[{l:2,seg:0,f0:.15,f1:.75,w:14,r:'main',dx:-6},{l:3,seg:0,f0:.2,f1:.85,w:7,r:'sec'}]},
   prop:(t,P)=>{const h=P.b[3].p[2];return `<line x1="98" y1="12" x2="${h[0]}" y2="${h[1]-4}" stroke="${EQ}" stroke-width="1.5"/><rect x="${h[0]-12}" y="${h[1]-5}" width="24" height="5" rx="2.5" fill="${EQ}"/>`},
   arrow:arrow(108,26,108,56)},
  rueck:{lbl:'Rücken',phases:['Oben','Unten'],
   static:()=>`<rect x="94" y="4" width="12" height="60" rx="3" fill="${EQ}" opacity=".0"/><rect x="40" y="3" width="120" height="7" rx="3" fill="${EQ}"/><rect x="70" y="112" width="60" height="8" rx="3" fill="${EQ}"/><rect x="96" y="120" width="8" height="26" fill="${EQ}"/><line x1="20" y1="146" x2="180" y2="146" stroke="var(--border-strong)" stroke-width="2"/>`,
   A:{head:[100,38,10],b:[{p:[[90,112],[86,128],[86,145]],w:13,c:FIG},{p:[[110,112],[114,128],[114,145]],w:13,c:FIG},{p:[[100,108],[100,60]],w:36,c:FIG},{p:[[82,62],[66,36],[58,12]],w:9,c:FIG},{p:[[118,62],[134,36],[142,12]],w:9,c:FIG}],mus:[{l:2,seg:0,f0:.2,f1:.9,w:11,r:'main',dx:-11},{l:2,seg:0,f0:.2,f1:.9,w:11,r:'main',dx:11},{l:2,seg:0,f0:.75,f1:1,w:8,r:'sec',dx:0},{l:3,seg:0,f0:.2,f1:1,w:6,r:'sec'},{l:4,seg:0,f0:.2,f1:1,w:6,r:'sec'}]},
   B:{head:[100,38,10],b:[{p:[[90,112],[86,128],[86,145]],w:13,c:FIG},{p:[[110,112],[114,128],[114,145]],w:13,c:FIG},{p:[[100,108],[100,60]],w:36,c:FIG},{p:[[82,64],[64,90],[58,66]],w:9,c:FIG},{p:[[118,64],[136,90],[142,66]],w:9,c:FIG}],mus:[{l:2,seg:0,f0:.2,f1:.9,w:11,r:'main',dx:-11},{l:2,seg:0,f0:.2,f1:.9,w:11,r:'main',dx:11},{l:2,seg:0,f0:.75,f1:1,w:8,r:'sec',dx:0},{l:3,seg:0,f0:.2,f1:1,w:6,r:'sec'},{l:4,seg:0,f0:.2,f1:1,w:6,r:'sec'}]},
   prop:(t,P)=>{const y=P.b[3].p[2][1];return `<line x1="100" y1="10" x2="100" y2="${y-3}" stroke="${EQ}" stroke-width="1.5"/><rect x="44" y="${y-3}" width="112" height="6" rx="3" fill="${EQ}"/>`},
   arrow:arrow(36,34,36,70)+arrow(164,34,164,70)}}},
 bank:{name:'Bankdrücken (Kurzhantel)',views:{
  seite:{lbl:'Seite',phases:['Oben','Unten'],
   static:()=>`<rect x="22" y="98" width="112" height="9" rx="4" fill="${EQ}"/><rect x="38" y="107" width="8" height="39" fill="${EQ}"/><rect x="110" y="107" width="8" height="39" fill="${EQ}"/><line x1="10" y1="146" x2="190" y2="146" stroke="var(--border-strong)" stroke-width="2"/>`,
   A:{head:[28,88,10],b:[{p:[[94,90],[126,78],[124,143]],w:14,c:FS},{p:[[44,91],[94,91]],w:25,c:FIG},{p:[[48,88],[48,60],[48,34]],w:9,c:FIG}],mus:[{l:1,seg:0,f0:.0,f1:.28,w:17,r:'main',dy:-2},{l:2,seg:0,f0:.1,f1:.9,w:6,r:'sec'}]},
   B:{head:[28,88,10],b:[{p:[[94,90],[126,78],[124,143]],w:14,c:FS},{p:[[44,91],[94,91]],w:25,c:FIG},{p:[[48,88],[60,92],[50,72]],w:9,c:FIG}],mus:[{l:1,seg:0,f0:.0,f1:.28,w:17,r:'main',dy:-2},{l:2,seg:0,f0:.1,f1:.9,w:6,r:'sec'}]},
   prop:(t,P)=>{const h=P.b[2].p[2];return `<circle cx="${h[0]}" cy="${h[1]-4}" r="8" fill="${EQ}"/><circle cx="${h[0]}" cy="${h[1]-4}" r="3" fill="var(--stage)"/>`},
   arrow:arrow(70,76,70,40)},
  front:{lbl:'Front',phases:['Oben','Unten'],
   static:()=>`<rect x="66" y="102" width="68" height="9" rx="4" fill="${EQ}"/><rect x="74" y="111" width="8" height="35" fill="${EQ}"/><rect x="118" y="111" width="8" height="35" fill="${EQ}"/><line x1="20" y1="146" x2="180" y2="146" stroke="var(--border-strong)" stroke-width="2"/>`,
   A:{head:[100,114,9],b:[{p:[[92,108],[88,128],[88,145]],w:13,c:FIG},{p:[[108,108],[112,128],[112,145]],w:13,c:FIG},{p:[[100,100],[100,96]],w:46,c:FIG},{p:[[78,96],[72,62],[74,34]],w:9,c:FIG},{p:[[122,96],[128,62],[126,34]],w:9,c:FIG}],mus:[{l:2,seg:0,f0:0,f1:1,w:13,r:'main',dx:0,dy:-3}]},
   B:{head:[100,114,9],b:[{p:[[92,108],[88,128],[88,145]],w:13,c:FIG},{p:[[108,108],[112,128],[112,145]],w:13,c:FIG},{p:[[100,100],[100,96]],w:46,c:FIG},{p:[[78,96],[62,98],[76,76]],w:9,c:FIG},{p:[[122,96],[138,98],[124,76]],w:9,c:FIG}],mus:[{l:2,seg:0,f0:0,f1:1,w:13,r:'main',dx:0,dy:-3}]},
   prop:(t,P)=>{const a=P.b[3].p[2],b=P.b[4].p[2];return `<rect x="${a[0]-12}" y="${a[1]-9}" width="24" height="8" rx="3" fill="${EQ}"/><rect x="${b[0]-12}" y="${b[1]-9}" width="24" height="8" rx="3" fill="${EQ}"/>`},
   arrow:arrow(62,70,62,38)+arrow(138,70,138,38)}}},
 plank:{name:'Plank',views:{seite:{lbl:'Seite',phases:['Halten','Halten'],
   static:()=>`<line x1="20" y1="146" x2="190" y2="146" stroke="var(--border-strong)" stroke-width="2"/>`,
   A:{head:[48,102,9],b:[{p:[[172,138],[112,118],[64,104]],w:15,c:FIG},{p:[[62,126],[88,132]],w:9,c:FIG},{p:[[66,104],[62,126]],w:9,c:FS}],mus:[{l:0,seg:1,f0:0,f1:1,w:9,r:'main',dy:-1},{l:0,seg:0,f0:.2,f1:.85,w:7,r:'sec'}]},
   B:{head:[48,102,9],b:[{p:[[172,138],[112,116],[64,104]],w:15,c:FIG},{p:[[62,126],[88,132]],w:9,c:FIG},{p:[[66,104],[62,126]],w:9,c:FS}],mus:[{l:0,seg:1,f0:0,f1:1,w:9,r:'main',dy:-1},{l:0,seg:0,f0:.2,f1:.85,w:7,r:'sec'}]},
   prop:()=>'',arrow:''}}},
 squat:{name:'Kniebeuge',views:{seite:{lbl:'Seite',phases:['Oben','Unten'],
   static:()=>`<line x1="20" y1="146" x2="190" y2="146" stroke="var(--border-strong)" stroke-width="2"/>`,
   A:{head:[100,18,10],b:[{p:[[96,70],[102,106],[100,143]],w:15,c:FIG},{p:[[96,68],[96,34]],w:22,c:FIG},{p:[[96,38],[112,52],[116,40]],w:8,c:FIG}],mus:[{l:0,seg:0,f0:.1,f1:.9,w:9,r:'main',dx:4},{l:1,seg:0,f0:.5,f1:1,w:8,r:'sec',dx:-8}]},
   B:{head:[110,44,10],b:[{p:[[80,106],[128,108],[102,143]],w:15,c:FIG},{p:[[80,104],[100,66]],w:22,c:FIG},{p:[[100,70],[118,84],[122,72]],w:8,c:FIG}],mus:[{l:0,seg:0,f0:.1,f1:.9,w:9,r:'main',dy:-5},{l:1,seg:0,f0:.0,f1:.5,w:8,r:'sec',dx:-8}]},
   prop:(t,P)=>{const h=P.b[2].p[2];return `<circle cx="${h[0]}" cy="${h[1]}" r="6" fill="${EQ}"/>`},arrow:arrow(150,50,150,90)}}}
};
function poseAt(v,t){const e=ease(t),A=v.A,B=v.B;
 const b=A.b.map((x,i)=>({p:lerpPts(x.p,B.b[i].p,e),w:x.w,c:x.c}));
 return {head:[L(A.head[0],B.head[0],e),L(A.head[1],B.head[1],e),A.head[2]],b,mus:A.mus};}
function figSVG(ex,view,t,opts={}){const v=EX[ex].views[view];if(!v)return '';const P=poseAt(v,t);
 let s=v.static();
 s+=P.b.map(x=>limb(x.p,x.w,x.c)).join('')+`<circle cx="${P.head[0]}" cy="${P.head[1]}" r="${P.head[2]}" fill="${FIG}"/>`;
 s+=P.mus.map(m=>{const pts=P.b[m.l].p.map(p=>[p[0]+(m.dx||0),p[1]+(m.dy||0)]);return part(pts,m.f0,m.f1,m.w,ROLE[m.r],m.seg)}).join('');
 s+=v.prop(t,P);
 if(!opts.noArrow)s+=v.arrow;
 return `<svg viewBox="0 0 200 150" width="100%" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${EX[ex].name}, ${v.lbl}">${s}</svg>`}
function stage(ex,view,opts={}){const v=EX[ex].views[view];const id='st'+Math.random().toString(36).slice(2,7);
 return `<div class="stage" data-clip="${ex}|${view}" style="height:${opts.h||150}px" aria-label="${EX[ex].name} ${v.lbl}, Antippen zum Abspielen"><span class="vl">${v.lbl}</span><div class="fz" style="height:100%;padding:${opts.pad||'14px 4px 0'}">${figSVG(ex,view,1)}</div><span class="play"><svg width="22" height="22" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z"/></svg></span></div>`}
function thumb(ex){return `<div class="thumb">${figSVG(ex,'seite',1,{noArrow:true})}</div>`}
/* Clip abspielen (nur nach Antippen, 3 Wdh., Reduced Motion: kein Loop) */
const RM=()=>window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches||document.body.dataset.rm==='1';
function playClip(el){if(el._raf){cancelAnimationFrame(el._raf);el._raf=0;el.classList.remove('playing');return}
 const [ex,view]=el.dataset.clip.split('|');const fz=el.querySelector('.fz');
 if(RM()){const w=fz.innerHTML;el.dataset.phase=el.dataset.phase==='0'?'1':'0';fz.innerHTML=figSVG(ex,view,+el.dataset.phase);return}
 el.classList.add('playing');const dur=2600,t0=performance.now();
 const tw=el.closest('[data-twin]');const siblings=tw?[...tw.querySelectorAll('[data-clip]')]:[el];
 const step=now=>{const k=(now-t0)/dur;if(k>=3){siblings.forEach(s=>{s.querySelector('.fz').innerHTML=figSVG(...s.dataset.clip.split('|').slice(0,1),s.dataset.clip.split('|')[1],1);s.classList.remove('playing');s._raf=0});return}
  const ph=k%1,t=ph<.5?ph*2:2-ph*2;siblings.forEach(s=>{const [e2,v2]=s.dataset.clip.split('|');s.querySelector('.fz').innerHTML=figSVG(e2,v2,t);s.classList.add('playing')});
  siblings.forEach(s=>s._raf=requestAnimationFrame(step))};
 siblings.forEach(s=>s._raf=requestAnimationFrame(step))}
/* ---------- Muskelkarte (beide Seiten + Legende) ---------- */
const MUS={ /* id: [[side,shape...]] */
 'brust':['f',[[41,52,9,7],[59,52,9,7]]],'schulter-vorne':['f',[[29,46,6,6],[71,46,6,6]]],'bizeps':['f',[[24,66,4,9],[76,66,4,9]]],
 'bauch-gerade':['f',[[50,78,6,16]]],'quadrizeps':['f',[[41,128,8,23],[59,128,8,23]]],'adduktoren':['f',[[48,118,3,14],[52,118,3,14]]],'unterarme':['f',[[19,92,3.5,10],[81,92,3.5,10]]],
 'latissimus':['b',[[39,64,8,15],[61,64,8,15]]],'oberer-ruecken':['b',[[50,46,12,9]]],'trizeps':['b',[[24,66,4,9],[76,66,4,9]]],
 'gesaess':['b',[[41,102,9,8],[59,102,9,8]]],'hamstrings':['b',[[41,130,7,20],[59,130,7,20]]],'waden':['b',[[41,172,5.5,14],[59,172,5.5,14]]],'schulter-hinten':['b',[[29,46,6,6],[71,46,6,6]]]
};
const MUSN={'brust':'Brust','schulter-vorne':'Vordere Schulter','bizeps':'Bizeps','bauch-gerade':'Gerader Bauch','quadrizeps':'Quadrizeps','latissimus':'Latissimus','oberer-ruecken':'Oberer Rücken','trizeps':'Trizeps','gesaess':'Gesäß','hamstrings':'Beinbeuger','waden':'Waden','adduktoren':'Adduktoren','unterarme':'Unterarme'};
function silhouette(){return `<circle cx="50" cy="14" r="10" fill="var(--figure)"/><rect x="45" y="22" width="10" height="9" fill="var(--figure)"/><path d="M30 34 Q50 28 70 34 L74 54 L72 96 Q50 108 28 96 L26 54Z" fill="var(--figure)"/><rect x="17" y="38" width="10" height="40" rx="5" fill="var(--figure)"/><rect x="73" y="38" width="10" height="40" rx="5" fill="var(--figure)"/><rect x="15" y="76" width="8" height="34" rx="4" fill="var(--figure)"/><rect x="77" y="76" width="8" height="34" rx="4" fill="var(--figure)"/><rect x="31" y="94" width="17" height="86" rx="8" fill="var(--figure)"/><rect x="52" y="94" width="17" height="86" rx="8" fill="var(--figure)"/><rect x="31" y="176" width="15" height="26" rx="6" fill="var(--figure)"/><rect x="54" y="176" width="15" height="26" rx="6" fill="var(--figure)"/>`}
function bodymap(o={}){const {main=[],sec=[],str=[],rec=null,w=150}=o;
 const col=id=>rec?(rec[id]!=null?['var(--recovery-'+rec[id]+')']:null):main.includes(id)?[ROLE.main]:sec.includes(id)?[ROLE.sec]:str.includes(id)?[ROLE.str,'var(--muscle-stretch)']:null;
 const side=(s)=>silhouette()+Object.entries(MUS).filter(([id,[sd]])=>sd===s).map(([id,[sd,sh]])=>{const c=col(id);if(!c)return '';return sh.map(e=>`<ellipse cx="${e[0]}" cy="${e[1]}" rx="${e[2]}" ry="${e[3]}" fill="${c[0]}" ${c[1]?`stroke="${c[1]}" stroke-width="1"`:rec?`stroke="var(--border-strong)" stroke-width=".8"`:''}/>`).join('')}).join('');
 return `<svg viewBox="0 0 210 204" width="${w}" role="img" aria-label="Muskelkarte vorn und hinten"><g>${side('f')}</g><g transform="translate(110,0)">${side('b')}</g></svg>`}
function legend(o={}){return `<div class="leg">${o.main!==false?`<span><i class="sw" style="background:var(--muscle-main)"></i>Hauptmuskel</span>`:''}${o.sec!==false?`<span><i class="sw" style="background:var(--muscle-sec)"></i>Nebenmuskel</span>`:''}${o.str?`<span><i class="sw hatch" style="border:1px solid var(--muscle-stretch)"></i>Gedehnt</span>`:''}</div>`}
