#!/usr/bin/env bash
# Starts the offline Supabase stub and `next start` (production build), runs the browser checks, then cleans up.
# Start-and-test must happen in ONE shell: background processes do not survive between sandbox tool calls.
set -euo pipefail
cd "$(dirname "$0")/../.."
PORT="${PORT:-3100}"
STUB_PORT=54321 node tests/browser/stub-supabase.mjs > /tmp/stub.log 2>&1 &
STUB=$!
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=stub NEXT_PUBLIC_APP_URL="http://127.0.0.1:$PORT" \
  npx next start -p "$PORT" > /tmp/next-start.log 2>&1 &
NEXT=$!
cleanup() { kill "$NEXT" "$STUB" 2>/dev/null || true; }
trap cleanup EXIT
for _ in $(seq 1 60); do curl -fs "http://127.0.0.1:$PORT/api/health" > /dev/null 2>&1 && break; sleep 1; done
BASE_URL="http://127.0.0.1:$PORT" node "${1:-tests/browser/hero-check.mjs}" "${2:-/tmp/browser-out}"
