#!/bin/bash
# the Windows program under Wine, for the same tests:  RUN=tests/run-wine.sh node tests/ai.mjs
D="Z:${1//\//\\}"; shift; X=(); for v in PLUG_HOME APPDATA LOCALAPPDATA PLUG_HELPER; do [ -n "${!v}" ] && X+=("$v=${!v}"); done
cd "$(dirname "$0")/../build/win/engine/"*/ && exec env -i HOME=/root PATH=$PATH WINEPREFIX=${WINEPREFIX:-/tmp/wp} DISPLAY=${DISPLAY:-:9} WINEDEBUG=-all PLUG_DATA="$D" PLUG_HIDDEN=1 "${X[@]}" /usr/lib/wine/wine64 "Plug Browser.exe" --no-sandbox --disable-gpu --in-process-gpu --remote-debugging-port=${DBG:-9333} "$@" > /tmp/wine-${DBG:-9333}.log 2>&1
