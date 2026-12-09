#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

VERSION="$(python3 -c 'import json; print(json.load(open("manifest.json"))["version"])')"
OUT_DIR="$ROOT_DIR/dist"
ZIP_NAME="history-archive-v${VERSION}.zip"
ZIP_PATH="$OUT_DIR/$ZIP_NAME"

mkdir -p "$OUT_DIR"
rm -f "$ZIP_PATH"

zip -r -X "$ZIP_PATH" \
  manifest.json \
  _locales \
  icons \
  src \
  -x "*.DS_Store"

echo "Built $ZIP_PATH"
unzip -l "$ZIP_PATH"
