#!/usr/bin/env bash
# Records the demo clips of docs/demo/ again: Simulation only, sample project, no SAP system.
# Needs: product-demo-agent-toolkit (after its "init"), ffmpeg, and code-server.
#   CODE_SERVER  path of the code-server binary (default: code-server on the PATH)
#   PORT         local port (default 8392)
#   FDM_DEMO_DIR working folder, deleted and created again (default ~/.cache/fdm-demo)
# usage: bash docs/demo/record.sh [clip-name ...]   (default: every film in docs/demo/films)
set -euo pipefail
R=$(cd "$(dirname "$0")/../.." && pwd)
CS=${CODE_SERVER:-code-server}
PORT=${PORT:-8392}
D=${FDM_DEMO_DIR:-$HOME/.cache/fdm-demo}
T=product-demo-agent-toolkit
WS=$D/ws/travel-app
clips=("$@")
[ ${#clips[@]} -gt 0 ] || clips=($(cd "$R/docs/demo/films" && ls *.film.json | sed 's/\.film\.json$//'))
(cd "$R" && npm run build >/dev/null && npx vsce package --no-dependencies --out "$D.vsix" >/dev/null)
pid=
serve() { # a new server and a new copy of the sample project: every run starts without history
  [ -z "$pid" ] || kill "$pid" 2>/dev/null || true
  rm -rf "$D"; mkdir -p "$D/ud/User" "$D/ws"
  cp -r "$R/samples/fdm-dummy" "$WS"; ln -s "$R/node_modules" "$WS/node_modules"
  cp "$R/docs/demo/settings.json" "$D/ud/User/settings.json"
  "$CS" --user-data-dir "$D/ud" --extensions-dir "$D/ext" --install-extension "$D.vsix" >/dev/null 2>&1
  "$CS" --auth none --bind-addr "127.0.0.1:$PORT" --user-data-dir "$D/ud" --extensions-dir "$D/ext" \
    --disable-telemetry --disable-update-check --disable-workspace-trust "$WS" >"$D/server.log" 2>&1 &
  pid=$!; sleep 6
}
trap '[ -z "$pid" ] || kill "$pid" 2>/dev/null || true' EXIT
# The inline clip for the README: 960 pixels wide, 8 frames a second, no sound, last frame held 2 s.
gif() {
  ffmpeg -loglevel error -y -i "$1" -filter_complex \
    "tpad=stop_mode=clone:stop_duration=2,fps=8,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" \
    "${1%.mp4}.gif"
}
for c in "${clips[@]}"; do
  # REUSE="<film>=<video id> ..." cuts the feature clips from a take that exists, without shooting.
  id=$(for r in ${REUSE:-}; do [ "${r%%=*}" = "$c" ] && echo "${r#*=}"; done || true)
  V=$HOME/.product-demo/videos/$id
  if [ -z "$id" ]; then
    id=$($T new "FDM demo $c" --session fdm-demo | grep -o 'its id is [a-z0-9]*' | awk '{print $4}')
    V=$HOME/.product-demo/videos/$id
    sed "s#__WS__#$WS#g; s#127.0.0.1:8392#127.0.0.1:$PORT#g" "$R/docs/demo/films/$c.film.json" >"$V/film.json"
    cp "$R/docs/demo/films/look.json" "$V/look.json"
    serve; $T rehearse "$id" | tail -1
    serve; $T shoot "$id" | tail -1
    # The whole walkthrough, as video only.
    $T cut "$id" --out "$R/docs/demo/$c.mp4" | tail -1
  fi
  # One short clip per feature, cut from the same take (films/clips.json).
  cp "$V/film.json" "$V/film.whole.json"
  for n in $(node -e 'for (const k of require(process.argv[1])[process.argv[2]] ?? []) console.log(k.name)' "$R/docs/demo/films/clips.json" "$c"); do
    node -e '
      const [, clips, film, c, n] = process.argv, fs = require("fs");
      const k = require(clips)[c].find((x) => x.name === n), f = JSON.parse(fs.readFileSync(film.replace(".json", ".whole.json")));
      const sp = Object.entries(k.speed ?? {}).map(([r, by]) => [...r.split("-").map(Number), by]);
      f.steps.forEach((s, i) => {
        delete s.cut; delete s.speed;
        if (i + 1 < k.steps[0] || i + 1 > k.steps[1]) s.cut = true;
        else for (const [a, b, by] of sp) if (i + 1 >= a && i + 1 <= b && !s.highlight) s.speed = by;
      });
      const whole = JSON.parse(fs.readFileSync(film.replace(".json", ".whole.json")));
      f.steps.forEach((s, i) => { if (!s.cut && !s.speed && whole.steps[i].speed) s.speed = whole.steps[i].speed; });
      fs.writeFileSync(film, JSON.stringify(f, null, 1));
    ' "$R/docs/demo/films/clips.json" "$V/film.json" "$c" "$n"
    $T cut "$id" --out "$R/docs/demo/$n.mp4" | tail -1
    gif "$R/docs/demo/$n.mp4"
    ls -la "$R/docs/demo/$n.mp4" "$R/docs/demo/$n.gif"
  done
  mv "$V/film.whole.json" "$V/film.json"
done
