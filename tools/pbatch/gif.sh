#!/bin/bash
# usage: gif.sh <id> <outdir>  -> Doppelbuehne-Frames (Basis, beide Ansichten) zu GIF
id=$1; out=$2; mkdir -p $out; tmp=$(mktemp -d)
for i in $(seq 0 15); do t=$(python3 -c "print(round($i/16,4))"); python3 render/tools/preview3d.py $id --times $t --tracks basis -o $tmp/f$(printf %02d $i).png >/dev/null 2>&1; done
convert -delay 8 -loop 0 $tmp/f*.png -layers Optimize $out/$id.gif && echo $out/$id.gif $(du -k $out/$id.gif|cut -f1)KB
