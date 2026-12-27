#!/bin/bash
# Builds Hearth's floating orb on this Mac, from the source in installer/orb. Nothing is downloaded.
# Usage: build_orb.sh            build when the source has changed, then print the app's path
#        build_orb.sh --can      succeed if this Mac has Apple's Swift compiler (never opens Apple's install dialog)
set -Eeuo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/installer/orb"
OUT="$ROOT/runtime/orb"
APP="$OUT/Hearth.app"

# /usr/bin/swiftc is a stub that opens an install dialog when the developer tools are missing, so ask xcode-select first.
can_build() { /usr/bin/xcode-select -p >/dev/null 2>&1 && /usr/bin/xcrun --find swiftc >/dev/null 2>&1; }
if [ "${1:-}" = "--can" ]; then can_build; exit; fi

STAMP="$(/usr/bin/shasum -a 256 "$SRC/HearthOrb.swift" "$SRC/Info.plist" "$0" | /usr/bin/shasum -a 256 | /usr/bin/cut -d' ' -f1)"
if [ -x "$APP/Contents/MacOS/HearthOrb" ] && [ "$(cat "$OUT/stamp" 2>/dev/null || true)" = "$STAMP" ]; then printf '%s\n' "$APP"; exit 0; fi
can_build || { printf 'The orb needs Apple'\''s free developer tools (xcode-select --install).\n' >&2; exit 3; }

/bin/mkdir -p "$OUT"
NEW="$(/usr/bin/mktemp -d "$OUT/build.XXXXXX")"
trap '/bin/rm -rf "$NEW"' EXIT
/bin/mkdir -p "$NEW/Hearth.app/Contents/MacOS" "$NEW/Hearth.app/Contents/Resources"
/usr/bin/xcrun swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos14.0" "$SRC/HearthOrb.swift" -o "$NEW/Hearth.app/Contents/MacOS/HearthOrb" >&2
/bin/cp "$SRC/Info.plist" "$NEW/Hearth.app/Contents/Info.plist"
/bin/cp "$ROOT/installer/assets/AppIcon.icns" "$NEW/Hearth.app/Contents/Resources/AppIcon.icns"
/usr/bin/codesign --force --sign - "$NEW/Hearth.app" >&2     # signed for this Mac only
/bin/rm -rf "$APP"
/bin/mv "$NEW/Hearth.app" "$APP"
printf '%s\n' "$STAMP" >"$OUT/stamp"
printf '%s\n' "$APP"
