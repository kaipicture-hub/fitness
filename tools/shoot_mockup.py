import sys,glob,os
from playwright.sync_api import sync_playwright
ORDER=['ziele','equip','beschw','heute','train','pause','typen1','typen2','bib','detail','plaene','fort','fasten','einst','fertig']
extra=[('heute','dark'),('train','dark'),('fort','dark')]
out='out/design/screens/'
exe=glob.glob('/opt/pw-browsers/chromium-*/chrome-linux*/chrome')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=exe[0] if exe else None)
    pg=b.new_page(viewport={'width':390,'height':844},device_scale_factor=1080/390)
    errs=[]
    pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.on('pageerror',lambda e:errs.append(str(e)))
    jobs=[(s,'light',f'{i+1:02d}_{s}.png') for i,s in enumerate(ORDER)]+[(s,'dark',f'{ORDER.index(s)+1:02d}_{s}_dunkel.png') for s,_ in extra]
    for s,th,fn in jobs:
        pg.goto(f'file://{os.path.abspath("out/design/mockup.html")}?shot=1&s={s}&theme={th}')
        pg.wait_for_timeout(150)
        pg.locator('#phone').screenshot(path=out+fn)
        h=pg.evaluate('document.getElementById("phone").offsetHeight');print(fn,h)
    print('ERR',errs)
    b.close()
