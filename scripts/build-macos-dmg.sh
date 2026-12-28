#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODE="${1:---notarize}"
case "$MODE" in
  --notarize) python3 "$ROOT_DIR/scripts/notarize_app.py" --check ;;
  --development) echo 'Development DMG: unsigned/unnotarized; not a distributable release.' ;;
  *) echo "usage: $0 [--notarize|--development]" >&2; exit 2 ;;
esac

APP_NAME="Hyper Jump"
DIST_DIR="${DIST_DIR:-dist}"
APP_BUNDLE_PATH="${APP_BUNDLE_PATH:-${DIST_DIR}/${APP_NAME}.app}"
STAGING_DIR="${STAGING_DIR:-${DIST_DIR}/dmg-root}"
SUFFIX=""
[[ "$MODE" != --development ]] || SUFFIX="-development-unnotarized"
DMG_NAME="${DMG_NAME:-${APP_NAME}-macOS-$(uname -m)${SUFFIX}.dmg}"
DMG_PATH="${DMG_PATH:-${DIST_DIR}/${DMG_NAME}}"
VOLUME_NAME="${VOLUME_NAME:-${APP_NAME}}"

if [[ ! -d "${APP_BUNDLE_PATH}" ]]; then
  echo "App bundle not found at ${APP_BUNDLE_PATH}" >&2
  exit 1
fi

rm -rf "${STAGING_DIR}"
mkdir -p "${STAGING_DIR}"
/usr/bin/ditto "${APP_BUNDLE_PATH}" "${STAGING_DIR}/${APP_NAME}.app"
if [[ "$MODE" == --notarize ]]; then
  python3 "$ROOT_DIR/scripts/notarize_app.py" "${STAGING_DIR}/${APP_NAME}.app"
fi
ln -s /Applications "${STAGING_DIR}/Applications"
rm -f "${DMG_PATH}"

hdiutil create \
  -volname "${VOLUME_NAME}" \
  -srcfolder "${STAGING_DIR}" \
  -ov \
  -format UDZO \
  "${DMG_PATH}"

if [[ "$MODE" == --notarize ]]; then
  python3 "$ROOT_DIR/scripts/notarize_app.py" --verify-archive "$DMG_PATH" --format dmg --expected-app "${APP_NAME}.app"
  echo "Created ${DMG_PATH} containing a notarized and stapled app (DMG itself is not notarized)."
else
  echo "Created development-only, unnotarized ${DMG_PATH}"
fi
