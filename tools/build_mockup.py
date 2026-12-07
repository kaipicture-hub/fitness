import json,os
b=os.path.dirname(os.path.abspath(__file__))+'/mockup_src/'
t=json.load(open('out/design/design_tokens.json'))
def vars(m,extra=''):return ';'.join(f'--{k}:{v}' for k,v in m.items())+extra
sh=t['elevation']
light=vars(t['color']['light'],f";--shadow:{sh['card']};--sheet:{sh['sheet']}")
dark=vars(t['color']['dark'],";--shadow:none;--sheet:0 -8px 32px rgba(0,0,0,.5)")
tok=f":root,body{{{light}}}\nbody[data-theme=dark]{{{dark}}}\nhtml[data-theme=dark]{{{dark}}}"
s=open(b+'shell.html').read().replace('/*TOKENS*/',tok).replace('/*CSS*/',open(b+'style.css').read()).replace('/*JS*/',''.join(open(b+f).read()+'\n' for f in['figs.js','app.js','main.js']))
open('out/design/mockup.html','w').write(s);print(len(s))
