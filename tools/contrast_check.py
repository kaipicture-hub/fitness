import json,sys
t=json.load(open(sys.argv[1] if len(sys.argv)>1 else 'out/design/design_tokens.json'))['color']
def L(h):
    h=h.lstrip('#');r,g,b=[int(h[i:i+2],16)/255 for i in(0,2,4)]
    f=lambda c:c/12.92 if c<=.03928 else((c+.055)/1.055)**2.4
    return .2126*f(r)+.7152*f(g)+.0722*f(b)
def cr(a,b):
    x,y=sorted([L(a),L(b)],reverse=True);return (x+.05)/(y+.05)
pairs=[('text','bg',4.5),('text','surface',4.5),('text-2','surface',4.5),('text-3','surface',4.5),('text-3','bg',4.5),('on-ink','ink',4.5),('on-accent','accent',4.5),
('success','success-soft',4.5),('caution','caution-soft',4.5),('danger','danger-soft',4.5),('info','info-soft',4.5),('pr','pr-soft',4.5),
('accent-graphic','surface',3),('accent-graphic','stage',3),('muscle-main','stage',3),('muscle-sec','stage',3),('muscle-stretch','stage',3),('figure','stage',1.5),('equipment','stage',3),('border-strong','surface',1.5)]
bad=0
for th in('light','dark'):
    for a,b,m in pairs:
        c=cr(t[th][a],t[th][b]);ok=c>=m;bad+=not ok
        print(f"{'OK ' if ok else 'FAIL'} {th:5} {a:15} on {b:12} {c:5.2f} (min {m})")
print('FAILS',bad)
