#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../frontend"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
./node_modules/.bin/esbuild tests/ocg-position-preview.test.tsx --bundle --platform=node --format=cjs --alias:@=./src --loader:.css=empty --jsx=automatic --outfile="$TMP_DIR/test.cjs" --define:import.meta.env='{}' --log-level=error
node --test "$TMP_DIR/test.cjs"
