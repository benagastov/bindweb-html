#!/bin/bash
# Builds the BindWeb edition of the Nim compiler: bwnim.wasm + bwnim.cjs.
#   NIM_SRC   Nim 2.0.14 source tree (with compiler/ and bin/nim)
#   EMSDK     Emscripten SDK
#   OUT       where bwnim.cjs and bwnim.wasm go
# The result is committed in toolchain/; nobody needs this to use BindWeb.
set -euo pipefail
umask 022
cd "$(dirname "$0")"
NIM_SRC=${NIM_SRC:-/opt/nim-2.0.14}
EMSDK=${EMSDK:-/opt/emsdk}
OUT=${OUT:-$PWD/../../toolchain/nim}
CACHE=${CACHE:-$HOME/.cache/bwnim/c6}
OPT=${OPT:--O2}
NIMFLAGS=${NIMFLAGS:---mm:arc -d:danger -d:leanCompiler}
LINKFLAGS=${LINKFLAGS:-}
export PATH="$EMSDK:$EMSDK/upstream/emscripten:$PATH" EM_CONFIG="$EMSDK/.emscripten"
export EM_CACHE=${EM_CACHE:-$HOME/.cache/bwnim/emcache}
WORK=${WORK:-$HOME/.cache/bwnim/nim}
mkdir -p "$OUT" "$CACHE" "$EM_CACHE" "$WORK/compiler" "$WORK/dist/checksums"

# Nim's compiler with two additions: every turn of a loop has its own variables
# (compiler/bwturn.nim), and window.Event is a property (compiler/bwdots.nim).
cp -r "$NIM_SRC/compiler/." "$WORK/compiler/"
cp -r "$NIM_SRC/dist/checksums/." "$WORK/dist/checksums/"
cp compiler/*.nim "$WORK/compiler/"
patch --quiet -d "$WORK/compiler" -p1 < page.patch

"$NIM_SRC/bin/nim" c --hints:off --warnings:off --path:"$WORK" \
  --os:linux --cpu:wasm32 --threads:off $NIMFLAGS \
  --cc:clang --clang.exe:emcc --clang.linkerexe:emcc \
  --noMain:on --panics:on -d:emscripten \
  --clang.options.always:"-w" --clang.options.speed:"$OPT" \
  --passL:"$OPT $LINKFLAGS" \
  --passL:"-sMODULARIZE=1 -sEXPORT_NAME=BwNim -sENVIRONMENT=web,worker" \
  --passL:"-sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=33554432 -sSTACK_SIZE=8388608" \
  --passL:"-sFORCE_FILESYSTEM=1 -sEXIT_RUNTIME=0 -sINVOKE_RUN=0 --no-entry" \
  --passL:"-sEXPORTED_FUNCTIONS=_NimMain,_bw_init,_bw_extend,_bw_compile,_bw_mem" \
  --passL:"-sEXPORTED_RUNTIME_METHODS=FS,HEAPU8" \
  --nimcache:"$CACHE" -o:"$OUT/bwnim.js" bwnim.nim
mv "$OUT/bwnim.js" "$OUT/bwnim.cjs"
# Nim writes the names of its source files into the program. They need not say
# where this computer keeps them: same length, other letters.
node -e '
const fs = require("fs"), [file, ...paths] = process.argv.slice(1);
let bytes = fs.readFileSync(file, "latin1");
for (const p of paths) bytes = bytes.split(p).join(("/bwnim" + "_".repeat(p.length)).slice(0, p.length));
fs.writeFileSync(file, bytes, "latin1");' "$OUT/bwnim.wasm" "$WORK" "$PWD"
chmod 644 "$OUT"/bwnim.*
ls -l "$OUT"
