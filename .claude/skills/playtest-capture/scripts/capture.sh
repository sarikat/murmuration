#!/usr/bin/env bash
# Capture a screenshot of the running Murmuration dev app via headless Chrome.
# Usage: capture.sh [WARMUP] [OUT_PATH] [PORT] [EXTRA_QUERY]
# EXTRA_QUERY is appended to the URL, e.g. "fly=1&solidity=0".
set -euo pipefail

WARMUP="${1:-2500}"
OUT="${2:-/tmp/murmuration-capture.png}"
PORT="${3:-5173}"
EXTRA="${4:-}"
URL="http://localhost:${PORT}/?warmup=${WARMUP}"
[ -n "$EXTRA" ] && URL="${URL}&${EXTRA}"

# Locate a Chrome/Chromium binary (macOS paths first, then PATH).
CHROME=""
for c in \
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  "/Applications/Chromium.app/Contents/MacOS/Chromium" \
  "$(command -v google-chrome 2>/dev/null || true)" \
  "$(command -v chromium 2>/dev/null || true)"; do
  if [ -n "$c" ] && [ -x "$c" ]; then CHROME="$c"; break; fi
done
if [ -z "$CHROME" ]; then
  echo "ERROR: no Chrome/Chromium binary found." >&2
  exit 1
fi

# Verify the dev server is up.
if ! curl -sf -o /dev/null "http://localhost:${PORT}/"; then
  echo "ERROR: dev server not responding on :${PORT}. Start it with 'npm run dev'." >&2
  exit 2
fi

# --use-gl=angle --use-angle=swiftshader: real (software) WebGL context.
# --virtual-time-budget: give the page time to load; the sim itself is advanced
#   by ?warmup=N in the URL, not by virtual time.
"$CHROME" \
  --headless=new \
  --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader \
  --window-size=1280,800 \
  --virtual-time-budget=8000 \
  --screenshot="$OUT" \
  "$URL" 2>/dev/null

if [ ! -s "$OUT" ]; then
  echo "ERROR: capture produced no output at $OUT." >&2
  exit 3
fi

echo "$OUT"
