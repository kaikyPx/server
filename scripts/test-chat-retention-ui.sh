#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../frontend"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
./node_modules/.bin/esbuild tests/chat-retention-ui.test.ts --bundle --platform=node --format=cjs --alias:@=./src --outfile="$TMP_DIR/test.cjs" --define:import.meta.env='{}' --log-level=error
node --test "$TMP_DIR/test.cjs"
