#!/usr/bin/env bash
# Upstream's own checks: backend tests, mypy, ruff and the frontend production build.
set -uo pipefail
UP="$(cd "$(dirname "$0")" && pwd)/upstream"; falhas=0
cd "$UP/backend"
.venv/bin/python -m pytest -q -p no:cacheprovider || falhas=1
.venv/bin/python -m mypy || falhas=1
.venv/bin/python -m ruff check --no-cache app tests || falhas=1
cd "$UP/frontend" && npm run build || falhas=1
exit $falhas
