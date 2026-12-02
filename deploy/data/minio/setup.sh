#!/usr/bin/env bash
# Buckets, policies and access keys of MinIO on the data server (docs/spec.md, "Réseau et
# pare-feu": one key per service, limited to its buckets). Safe to run again.
#   sudo /opt/integris/deploy/data/minio/setup.sh
#   api:    read/write "projects", read "templates" (write official templates under org/),
#           read/write "exam-papers", read/write "receipts", read/delete "compile-output",
#           write/delete "compile-cache", read ops/backup-status.json (monitoring).
#   worker: read/write "compile-output" and "compile-cache" only; NO right on "projects".
#   backup: read every bucket (nightly mirror), write ops/backup-status.json only.
set -euo pipefail
. "$(dirname "$0")/../../common/lib.sh"
require_root
SHARED=$SECRETS/shared.env
[ -s "$SHARED" ] || die "$SHARED manquant (gen-secrets.sh data)"
MINIO_API_SECRET_KEY=$(env_get "$SHARED" MINIO_API_SECRET_KEY)
MINIO_WORKER_SECRET_KEY=$(env_get "$SHARED" MINIO_WORKER_SECRET_KEY)
MINIO_BACKUP_SECRET_KEY=$(env_get "$SHARED" MINIO_BACKUP_SECRET_KEY)
export MINIO_API_SECRET_KEY MINIO_WORKER_SECRET_KEY MINIO_BACKUP_SECRET_KEY

# The script goes in through stdin: a time limit, SIGKILL 5 seconds after (never without bound).
timeout -k 5 180 "$DEPLOY/ops/dc" exec -T \
  -e MINIO_API_SECRET_KEY -e MINIO_WORKER_SECRET_KEY -e MINIO_BACKUP_SECRET_KEY \
  minio bash -s <<'SCRIPT'
set -euo pipefail
mc alias set local https://data.latex.internal:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
for bucket in templates projects exam-papers receipts compile-output compile-cache ops; do
  mc mb --ignore-existing "local/$bucket" >/dev/null
done
# Nothing is ever public: every object goes out through the API (files domain, signed links).
for bucket in templates projects exam-papers receipts compile-output compile-cache ops; do
  mc anonymous set none "local/$bucket" >/dev/null
done

cat >/tmp/integris-api.json <<'POLICY'
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": ["arn:aws:s3:::projects/*"] },
    { "Effect": "Allow", "Action": ["s3:ListBucket"],
      "Resource": ["arn:aws:s3:::projects", "arn:aws:s3:::compile-output", "arn:aws:s3:::compile-cache"] },
    { "Effect": "Allow", "Action": ["s3:GetObject"], "Resource": ["arn:aws:s3:::templates/*"] },
    { "Effect": "Allow", "Action": ["s3:PutObject", "s3:DeleteObject"],
      "Resource": ["arn:aws:s3:::templates/org/*"] },
    { "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": ["arn:aws:s3:::exam-papers/*"] },
    { "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": ["arn:aws:s3:::receipts/*"] },
    { "Effect": "Allow", "Action": ["s3:GetObject", "s3:DeleteObject"],
      "Resource": ["arn:aws:s3:::compile-output/*"] },
    { "Effect": "Allow", "Action": ["s3:PutObject", "s3:DeleteObject"],
      "Resource": ["arn:aws:s3:::compile-cache/*"] },
    { "Effect": "Allow", "Action": ["s3:GetObject"],
      "Resource": ["arn:aws:s3:::ops/backup-status.json"] }
  ]
}
POLICY
cat >/tmp/integris-worker.json <<'POLICY'
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": ["arn:aws:s3:::compile-output/*", "arn:aws:s3:::compile-cache/*"] }
  ]
}
POLICY
cat >/tmp/integris-backup.json <<'POLICY'
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:GetObject", "s3:ListBucket", "s3:GetBucketLocation"],
      "Resource": ["arn:aws:s3:::*"] },
    { "Effect": "Allow", "Action": ["s3:PutObject"],
      "Resource": ["arn:aws:s3:::ops/backup-status.json"] }
  ]
}
POLICY
for service in api worker backup; do
  mc admin policy create local "integris-$service" "/tmp/integris-$service.json" >/dev/null
  rm -f "/tmp/integris-$service.json"
done
mc admin user add local integris-api "$MINIO_API_SECRET_KEY" >/dev/null
mc admin user add local integris-worker "$MINIO_WORKER_SECRET_KEY" >/dev/null
mc admin user add local integris-backup "$MINIO_BACKUP_SECRET_KEY" >/dev/null
for service in api worker backup; do
  mc admin policy attach local "integris-$service" --user "integris-$service" >/dev/null 2>&1 || true
done
mc admin user list local
SCRIPT
say "MinIO prêt : buckets, politiques et clés integris-api, integris-worker, integris-backup."
