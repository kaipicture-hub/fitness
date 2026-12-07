#!/bin/bash
# PNGs 1080 px Breite (390 px * 2,76923), Höhe = Inhaltshöhe
O=${O:-$PWD/out/nutrition}
C="google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars"
shot(){
 U="file://$O/mockup.html?bare=1&$2"
 H=$($C --window-size=390,844 --virtual-time-budget=2000 --dump-dom "$U" 2>/dev/null | grep -o '<title>H[0-9]*' | grep -o '[0-9]*')
 $C --force-device-scale-factor=2.76923 --window-size=390,${H:-844} --screenshot=$O/screens/$1.png "$U" >/dev/null 2>&1
 echo "$1 $H"
}
shot 1a_heute_fasttag "s=heute&mode=fast"
shot 1b_heute_esstag "s=heute&mode=eat"
shot 2a_suchen "s=suchen"
shot 2b_scanner "s=suchen&scan=1"
shot 3_erfassen "s=erfassen"
shot 4_ziele "s=ziele"
shot 5a_kalender "s=kalender"
shot 5b_fasten_check "s=kalender&gate=1"
shot 6_rezept "s=rezept"
