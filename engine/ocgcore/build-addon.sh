#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
NODE_HEADERS="${NODE_HEADERS:-$(dirname "$(dirname "$(command -v node)")")/include/node}"
if [[ ! -f "$NODE_HEADERS/node_api.h" ]]; then NODE_HEADERS=/usr/include/node; fi
[[ -f "$NODE_HEADERS/node_api.h" ]] || { echo 'Instale os headers do Node ou defina NODE_HEADERS.' >&2; exit 1; }
mkdir -p native/build/Release
# The source and shared library are the pinned Reborn build, not the old JS engine.
g++ -std=c++17 -O2 -fPIC -shared -DNAPI_VERSION=8 -I"$NODE_HEADERS" -Ivendor/ygopro-core native/ocg_bridge.cpp -Lnative/lib -locgcore -lsqlite3 -Wl,-rpath,'$ORIGIN/../../lib' -o native/build/Release/metaduel_ocg.node
node -e "console.log(require('./driver').health())"
