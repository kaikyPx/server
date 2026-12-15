#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CORE="$ROOT/vendor/ygopro-core"
LIB_DIR="$ROOT/native/lib"
EXPECTED_CORE="46779fbe40e6a9bd8967f5dc6a03f4eaa6550d57"
EXPECTED_LUA="6e22fedb74cf0c9b6656e9fce8b7331db847c605"

if [[ ! -f "$CORE/ocgapi.h" ]]; then
  echo "Fontes OCGCore ausentes. Execute: npm run engine:fetch" >&2; exit 1
fi
if [[ -f "$CORE/.metaduel-source.json" ]]; then
  python3 "$ROOT/verify-core-source.py"
else
  [[ -d "$CORE/.git" ]] || { echo "Fonte não versionada nem marcada; execute engine:fetch." >&2; exit 1; }
  [[ "$(git -C "$CORE" rev-parse HEAD)" == "$EXPECTED_CORE" ]] || { echo "Commit OCGCore incorreto." >&2; exit 1; }
  [[ "$(git -C "$CORE/lua/src" rev-parse HEAD)" == "$EXPECTED_LUA" ]] || { echo "Commit Lua incorreto." >&2; exit 1; }
fi

cd "$CORE"
if [[ ! -x ./premake5 ]]; then
  if command -v premake5 >/dev/null 2>&1; then
    ln -sf "$(command -v premake5)" ./premake5
  else
    echo "premake5 não encontrado. Instalando com o script do OCGCore..."
    ./scripts/install-premake5.sh linux
  fi
fi
./premake5 gmake2
make -C build ocgcoreshared config=release -j"$(nproc)"
mkdir -p "$LIB_DIR"
LIBRARY="$(find "$CORE/build" -type f \( -name 'libocgcore.so' -o -name 'libocgcore.dylib' \) -print -quit)"
[[ -n "$LIBRARY" ]] || { echo "Biblioteca libocgcore não encontrada." >&2; exit 1; }
cp "$LIBRARY" "$LIB_DIR/libocgcore.so"
echo "Biblioteca OCGCore copiada para $LIB_DIR/libocgcore.so"
