#!/bin/bash
# Makes build/Plug-Browser-Setup.exe.  installer/make.sh [version] [file]    Needs Node 22+, Go, go-winres (GOWINRES) and NSIS 3.
set -e; cd "$(dirname "$0")/.."; v=${1:-$(node -p 'JSON.parse(fs.readFileSync("package.json")).version')}; out=$(realpath -m "${2:-build/Plug-Browser-Setup.exe}"); e=$(node -p 'JSON.parse(fs.readFileSync("package.json")).engine')
sum=$(curl -fsSL --retry 3 "https://github.com/electron/electron/releases/download/v$e/SHASUMS256.txt" | awk -v n="*electron-v$e-win32-x64.zip" '$2==n{print $1}'); [ ${#sum} = 64 ]
node build.mjs setup --version="$v"; mkdir -p "$(dirname "$out")"; (cd installer && makensis -V2 -DVERSION="$v" -DFROM=../build/setup -DENGINE="$e" -DSUM="$sum" -DOUT="$out" plug.nsi); ls -la "$out"
