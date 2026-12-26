#!/usr/bin/env bash
set -euo pipefail

# Automated health-check & rollback helper for AURA production deployments
HEALTH_URL="${AURA_HEALTH_URL:-http://127.0.0.1:3000/api/health/ready}"
PREV_COMMIT="${1:-HEAD~1}"

echo "[aura-rollback] Probing $HEALTH_URL ..."
if curl -fsS --max-time 5 "$HEALTH_URL" >/dev/null 2>&1; then
  echo "[aura-rollback] Readiness probe passed; no rollback needed."
  exit 0
fi

echo "[aura-rollback] Readiness probe failed! Rolling back to $PREV_COMMIT ..."
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git checkout --detach "$PREV_COMMIT"
  npm ci --omit=dev
  npm run build
  echo "[aura-rollback] Rebuilt at $PREV_COMMIT. Restart your process manager (pm2/systemd/docker)."
else
  echo "[aura-rollback] Not a git repository; restore the latest verified backup from ./data/backups/."
  exit 1
fi
