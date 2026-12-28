#!/bin/bash
# run.sh <data folder> [args]: runs the plain build (node build.mjs dev) on Linux for testing. ELECTRON is an unpacked Electron of the version in package.json.
export PLUG_DATA=$1; shift; export DISPLAY=${DISPLAY:-:9}; P=(); [ -n "$HTTPS_PROXY" ] && P=("--proxy-server=$HTTPS_PROXY" "--proxy-bypass-list=127.0.0.1;localhost;*.localhost;*.test")
exec "${ELECTRON:-$(dirname "$0")/../el/electron}" --no-sandbox "${P[@]}" --remote-debugging-port=${DBG:-9333} "$(dirname "$0")/build/app" "$@"
