#!/usr/bin/env bash
# Starts the API and the frontend of the demo in the background (same commands as upstream's
# .claude/launch.json, with the Linux venv path). Logs in ./logs. Stop with: bash stop.sh
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"; UP="$AQUI/upstream"; mkdir -p "$AQUI/logs"
cd "$UP"
nohup backend/.venv/bin/python -m uvicorn app.main:create_app --factory --app-dir backend \
  --env-file backend/.env.demo --host 127.0.0.1 --port 8000 > "$AQUI/logs/api.log" 2>&1 &
nohup npm --prefix frontend run dev -- --mode demo --port 5173 --strictPort \
  > "$AQUI/logs/frontend.log" 2>&1 &
for i in $(seq 30); do
  curl -sf -o /dev/null http://127.0.0.1:8000/docs && curl -sf -o /dev/null http://localhost:5173/ && break
  sleep 1
done
curl -s -o /dev/null -w "API      http://127.0.0.1:8000/docs  %{http_code}\n" http://127.0.0.1:8000/docs
curl -s -o /dev/null -w "Frontend http://localhost:5173       %{http_code}\n" http://localhost:5173/
