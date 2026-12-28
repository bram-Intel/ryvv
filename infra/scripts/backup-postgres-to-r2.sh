#!/usr/bin/env bash
# Daily Encrypted PostgreSQL + PostGIS Backup to Private Cloudflare R2 (ryvv-db-backups)
# Schedule via cron on Contabo VPS (e.g., 0 2 * * * /opt/ryvv/infra/scripts/backup-postgres-to-r2.sh)
set -euo pipefail

: "${POSTGRES_USER:=ryvv}"
: "${POSTGRES_DB:=ryvv_prod}"
: "${BACKUP_ENCRYPTION_KEY:?Set BACKUP_ENCRYPTION_KEY (openssl rand -base64 32)}"
: "${R2_ACCOUNT_ID:?Set R2_ACCOUNT_ID}"
: "${R2_BACKUP_BUCKET:=ryvv-db-backups}"
: "${AWS_ACCESS_KEY_ID:?Set R2 access key as AWS_ACCESS_KEY_ID}"
: "${AWS_SECRET_ACCESS_KEY:?Set R2 secret key as AWS_SECRET_ACCESS_KEY}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TMP_FILE="/tmp/ryvv_${POSTGRES_DB}_${STAMP}.sql.gz.enc"
R2_ENDPOINT="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

echo "[ryvv-backup] Dumping & encrypting ${POSTGRES_DB} at ${STAMP}..."
docker exec ryvv-prod-postgres pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --no-owner --no-acl \
  | gzip -9 \
  | openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_ENCRYPTION_KEY -out "${TMP_FILE}"

echo "[ryvv-backup] Uploading encrypted archive to s3://${R2_BACKUP_BUCKET}/daily/${STAMP}.sql.gz.enc..."
aws s3 cp "${TMP_FILE}" "s3://${R2_BACKUP_BUCKET}/daily/${STAMP}.sql.gz.enc" \
  --endpoint-url "${R2_ENDPOINT}" \
  --region auto

rm -f "${TMP_FILE}"
echo "[ryvv-backup] Backup completed cleanly."
