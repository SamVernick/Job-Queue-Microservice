#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ -f .env ]]; then
  set -a
  source .env
  set +a
fi

DATABASE_HOST="${DATABASE_HOST:-localhost}"
DATABASE_PORT="${DATABASE_PORT:-55432}"
DATABASE_NAME="${DATABASE_NAME:-job_queue}"
DATABASE_USER="${DATABASE_USER:-user}"
DATABASE_PASSWORD="${DATABASE_PASSWORD:-password}"
REDIS_URL="${REDIS_URL:-redis://localhost:6379}"

PGBIN="${PGBIN:-/opt/homebrew/opt/postgresql@18/bin}"
PGDATA="${PGDATA:-$ROOT_DIR/.dev/postgres}"
PGLOG="${PGLOG:-$ROOT_DIR/.dev/postgres.log}"

if [[ ! -x "$PGBIN/postgres" ]]; then
  if command -v postgres >/dev/null 2>&1; then
    PGBIN="$(dirname "$(command -v postgres)")"
  else
    echo "PostgreSQL binaries not found. Install PostgreSQL first."
    exit 1
  fi
fi

mkdir -p "$(dirname "$PGDATA")"

if [[ ! -f "$PGDATA/PG_VERSION" ]]; then
  "$PGBIN/initdb" -D "$PGDATA" --username "$USER" --auth-local=trust --auth-host=scram-sha-256 >/dev/null
fi

if ! "$PGBIN/pg_isready" -h "$DATABASE_HOST" -p "$DATABASE_PORT" >/dev/null 2>&1; then
  "$PGBIN/pg_ctl" -D "$PGDATA" -l "$PGLOG" -o "-p $DATABASE_PORT" start >/dev/null
fi

"$PGBIN/pg_isready" -h "$DATABASE_HOST" -p "$DATABASE_PORT" >/dev/null

"$PGBIN/psql" -h /tmp -p "$DATABASE_PORT" -d postgres -U "$USER" \
  -v ON_ERROR_STOP=1 \
  -v app_user="$DATABASE_USER" \
  -v app_password="$DATABASE_PASSWORD" \
  -v app_db="$DATABASE_NAME" <<'SQL'
SELECT format('CREATE ROLE %I WITH LOGIN PASSWORD %L', :'app_user', :'app_password')
WHERE NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = :'app_user');
\gexec

SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'app_user', :'app_password');
\gexec

SELECT format('CREATE DATABASE %I OWNER %I', :'app_db', :'app_user')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'app_db');
\gexec
SQL

if ! redis-cli -u "$REDIS_URL" ping >/dev/null 2>&1; then
  brew services start redis >/dev/null 2>&1 || redis-server --daemonize yes >/dev/null 2>&1 || true
fi

redis-cli -u "$REDIS_URL" ping >/dev/null

exec npm run dev
