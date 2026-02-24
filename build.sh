#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

VERSION=$(grep '"version"' static/manifest.json | head -1 | sed 's/.*: *"\(.*\)".*/\1/')
PACKAGE_DIR="package"

echo "Building ShortsBlock v${VERSION}..."

# Run esbuild to produce dist/
npm run build

echo "Packaging from dist/..."
rm -rf "$PACKAGE_DIR"
mkdir -p "$PACKAGE_DIR"

# ——— Chrome Build ———
echo "Packaging Chrome build..."

CHROME_TMP=$(mktemp -d)

cp -r dist/* "$CHROME_TMP/"

# Chrome Web Store requires background.service_worker
python3 -c "
import json
with open('$CHROME_TMP/manifest.json', 'r') as f:
    m = json.load(f)
if 'scripts' in m.get('background', {}):
    scripts = m['background'].pop('scripts')
    m['background']['service_worker'] = scripts[0]
with open('$CHROME_TMP/manifest.json', 'w') as f:
    json.dump(m, f, indent=2)
"

CHROME_ZIP="$PACKAGE_DIR/shortsblock-chrome-v${VERSION}.zip"
(
  cd "$CHROME_TMP"
  zip -r9 "$SCRIPT_DIR/$CHROME_ZIP" .
)
rm -rf "$CHROME_TMP"
echo "  -> $CHROME_ZIP"

# ——— Firefox Build ———
echo "Packaging Firefox build..."

FIREFOX_TMP=$(mktemp -d)
trap 'rm -rf "$FIREFOX_TMP"' EXIT

cp -r dist/* "$FIREFOX_TMP/"

# Add Firefox gecko ID (manifest already uses background.scripts)
python3 -c "
import json
with open('$FIREFOX_TMP/manifest.json', 'r') as f:
    m = json.load(f)
m['browser_specific_settings'] = {
    'gecko': {
        'id': 'shortsblock@example.com',
        'strict_min_version': '109.0'
    }
}
with open('$FIREFOX_TMP/manifest.json', 'w') as f:
    json.dump(m, f, indent=2)
"

FIREFOX_ZIP="$PACKAGE_DIR/shortsblock-firefox-v${VERSION}.zip"
(
  cd "$FIREFOX_TMP"
  zip -r9 "$SCRIPT_DIR/$FIREFOX_ZIP" .
)
echo "  -> $FIREFOX_ZIP"

echo ""
echo "Build complete!"
echo "  Chrome:  $CHROME_ZIP"
echo "  Firefox: $FIREFOX_ZIP"
