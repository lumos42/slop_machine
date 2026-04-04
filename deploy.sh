#!/usr/bin/env bash
# Run from the repo root on the server to pull and restart.
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
SERVICE="slop-machine"

echo "==> Pulling latest code..."
git -C "$APP_DIR" pull

echo "==> Installing/updating Python deps..."
"$APP_DIR/backend/.venv/bin/pip" install -q -r "$APP_DIR/backend/requirements.txt"

echo "==> Building frontend..."
cd "$APP_DIR/frontend"
npm ci --prefer-offline
npm run build

echo "==> Restarting service..."
sudo systemctl restart "$SERVICE"

echo "==> Done. Status:"
sudo systemctl status "$SERVICE" --no-pager -l
