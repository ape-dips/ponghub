#!/bin/bash
set -euo pipefail

cd /app

python3 -m compileall server >/dev/null

pnpm --dir client build >/dev/null

python3 server/app.py &
backend_pid=$!

pnpm --dir client start --hostname 0.0.0.0 --port "${PORT:-3000}" &
frontend_pid=$!

attempt=0
until curl -fs "http://127.0.0.1:${PORT:-3000}" >/dev/null 2>&1; do
  if [ "$attempt" -ge 30 ]; then
    echo "Frontend failed to start within the expected time" >&2
    kill "$backend_pid" "$frontend_pid" 2>/dev/null || true
    wait "$backend_pid" "$frontend_pid" || true
    exit 1
  fi
  attempt=$((attempt + 1))
  sleep 1
done

echo "Frontend is reachable on port ${PORT:-3000}" >&2

wait -n "$backend_pid" "$frontend_pid"
