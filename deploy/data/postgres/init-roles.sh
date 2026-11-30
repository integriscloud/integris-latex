#!/usr/bin/env bash
# First start of PostgreSQL only (docker-entrypoint-initdb.d): two roles besides the
# superuser `postgres`, which never leaves the data server.
#   integris_owner  owns the database and the schema: migrations (prisma migrate deploy), seed.
#   integris_app    the API: reads and writes rows, never changes the schema.
set -euo pipefail
: "${INTEGRIS_OWNER_PASSWORD:?}" "${INTEGRIS_APP_PASSWORD:?}" "${POSTGRES_DB:?}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v owner_password="$INTEGRIS_OWNER_PASSWORD" -v app_password="$INTEGRIS_APP_PASSWORD" \
  -v db="$POSTGRES_DB" <<'SQL'
CREATE ROLE integris_owner LOGIN PASSWORD :'owner_password';
CREATE ROLE integris_app LOGIN PASSWORD :'app_password';
ALTER DATABASE :"db" OWNER TO integris_owner;
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE :"db" TO integris_owner, integris_app;
SQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
ALTER SCHEMA public OWNER TO integris_owner;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO integris_app;
-- Every table and sequence the migrations create is usable by the API, nothing more.
ALTER DEFAULT PRIVILEGES FOR ROLE integris_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO integris_app;
ALTER DEFAULT PRIVILEGES FOR ROLE integris_owner IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO integris_app;
SQL
