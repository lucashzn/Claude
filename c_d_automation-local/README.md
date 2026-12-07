# c_d_automation-local

Builds and runs [Guigo710/C_d_automation](https://github.com/Guigo710/C_d_automation) on Linux
without Docker (for example in a Claude Code cloud container), **without changing the upstream
project**. Upstream is cloned into `./upstream` (gitignored). Only upstream's own gitignored
outputs are created there: `backend/.venv`, `backend/.env.demo`, `frontend/.env.demo` and
`frontend/node_modules`. `git -C upstream status` stays empty.

## Use

```bash
bash setup.sh    # clone upstream, PostgreSQL on :54329, venv + deps, demo DB, npm ci
bash start.sh    # API on 127.0.0.1:8000, frontend on localhost:5173 (logs in ./logs)
bash check.sh    # upstream checks: pytest, mypy, ruff, frontend build
node smoke.js    # browser login as Ana and Bruno, screenshots in ./screenshots
bash stop.sh
```

`.claude/launch.json` has the same two servers for Claude Code's preview (`api-demo-linux`,
`frontend-demo`) when this folder is the project root.

## Standalone demo HTML

See [static-demo/README.md](static-demo/README.md): a single HTML file of the frontend with a
simulated API, to send to prospects.

## What differs from upstream's instructions, and why

| Upstream (Windows + Docker) | Here | Why |
|---|---|---|
| `docker compose -p destak up -d db-test` | native PostgreSQL on the same port 54329 and password `postgres`, data in `/var/lib/postgresql/cda` (Docker is still used if it is running) | no Docker daemon in the cloud container |
| `backend/.venv/Scripts/python.exe` | `backend/.venv/bin/python` | Linux venv layout |
| `pip install -e ".[dev]"` | installs the dependencies listed in `pyproject.toml`, not the package itself | the editable install writes `cda_backend.egg-info` into the upstream tree; the app is imported from `upstream/backend` anyway |
| `npm install` | `npm ci` | `npm install` rewrote upstream's `package-lock.json` |

Requires: python3.12, PostgreSQL 16 binaries (or Docker), Node 22, and root (to run
PostgreSQL as the `postgres` user). Verified on 2026-12-07 against upstream `main`:
92 tests passed, mypy and ruff clean, frontend build OK, demo login with no console errors.

Upstream changes are not pulled automatically: `git -C upstream pull --ff-only`, then `bash setup.sh`.
