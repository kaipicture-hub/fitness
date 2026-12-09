#!/bin/bash
# usage: tools/pbatch/gif.sh <id> <outdir> [frames=20]
# Alle Spuren (Basis, Fehler, Anpassungen) je Frame, Frame-Dauer aus tempo + hold -> Echtzeit (eine Wiederholung).
# Aus dem Repo-Root aufrufen. Frames sequenziell (preview3d nutzt eindeutige Temp-Dateien).
id=$1; out=$2; n=${3:-20}; mkdir -p "$out"; tmp=$(mktemp -d)
dur=$(python3 - "$id" <<'P'
import json,sys
d=json.load(open(f"data/poses/{sys.argv[1]}.json"))
print(sum(t["dauer"] for t in d["tempo"])+sum(k.get("hold",0) for k in d["keyframes"]))
P
)
delay=$(python3 -c "print(max(2,round($dur/$n*100)))")
for i in $(seq 0 $((n-1))); do t=$(python3 -c "print(round($i/$n,4))"); python3 render/tools/preview3d.py $id --times $t -o $tmp/f$(printf %02d $i).png >/dev/null 2>&1; done
convert -delay $delay -loop 0 $tmp/f*.png -layers Optimize "$out/$id.gif" && echo "$out/$id.gif dauer=${dur}s delay=${delay}cs $(du -k "$out/$id.gif"|cut -f1)KB"
rm -rf $tmp
