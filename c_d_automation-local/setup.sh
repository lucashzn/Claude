#!/usr/bin/env bash
# Builds and prepares Guigo710/C_d_automation for the local demo on Linux without Docker
# (e.g. a Claude Code cloud container). The upstream project is cloned into ./upstream and
# none of its tracked files are changed: only its own gitignored outputs are created
# (backend/.venv, backend/.env.demo, frontend/.env.demo, frontend/node_modules).
# Idempotent. Usage:  bash setup.sh
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
UP="$AQUI/upstream"
REPO_URL="${UPSTREAM_URL:-https://github.com/Guigo710/C_d_automation}"
PORTA=54329                      # same port/password as upstream's db-test compose service
DADOS=/var/lib/postgresql/cda
PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)"

# 1. Upstream source
if [ ! -d "$UP/.git" ]; then
  GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 "$REPO_URL" "$UP"
fi

# 2. PostgreSQL on :54329 (Docker if available, otherwise native PostgreSQL)
if pg_isready -h localhost -p "$PORTA" -q 2>/dev/null; then
  :
elif docker info >/dev/null 2>&1; then
  (cd "$UP" && docker compose -p destak up -d db-test)
else
  [ -n "$PGBIN" ] || { echo "PostgreSQL not found: install postgresql-16" >&2; exit 1; }
  if [ ! -s "$DADOS/PG_VERSION" ]; then
    install -d -o postgres -g postgres "$DADOS"
    PW="$(mktemp)"; echo postgres > "$PW"; chown postgres "$PW"
    su postgres -c "$PGBIN/initdb -D $DADOS -U postgres --pwfile=$PW -A scram-sha-256" >/dev/null
    rm -f "$PW"
  fi
  su postgres -c "$PGBIN/pg_ctl -D $DADOS -o '-p $PORTA -k /tmp' -l $DADOS/log -w start"
fi

# 3. Backend: venv + dependencies (not an editable install, so nothing is written to the
#    upstream tree; the app is imported from upstream/backend via cwd / --app-dir)
cd "$UP/backend"
[ -x .venv/bin/python ] || python3.12 -m venv .venv
mapfile -t DEPS < <(.venv/bin/python - <<'PY'
import tomllib
p = tomllib.load(open("pyproject.toml", "rb"))["project"]
print("\n".join(p["dependencies"] + p.get("optional-dependencies", {}).get("dev", [])))
PY
)
.venv/bin/python -m pip install -q "${DEPS[@]}"

# 4. Demo database + .env.demo files (upstream's own script)
.venv/bin/python -m app.demo.preparar

# 5. Frontend dependencies (npm ci keeps package-lock.json untouched)
cd "$UP/frontend"
npm ci --no-audit --no-fund --loglevel=error

echo "Ready. Run: bash $AQUI/start.sh   (API :8000, frontend :5173)"
