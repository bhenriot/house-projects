#!/usr/bin/env bash
# Gets the latest commit into the production clone, rebuilds and restarts. Migrations run when the server starts.
#   /home/boris/core/house-projects/scripts/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
[ "$(pwd)" = /home/boris/core/house-projects ] || { echo "Run it from the production clone, /home/boris/core/house-projects" >&2; exit 1; }
git pull --ff-only
export GIT_SHA=$(git rev-parse --short HEAD)
mkdir -p backups # if Docker makes it, it belongs to root and backups fail
docker compose up -d --build
for _ in $(seq 30); do
  if curl -fsS -m 5 http://127.0.0.1:8340/api/health 2>/dev/null | grep -q "\"version\":\"$GIT_SHA\""; then
    echo "deployed $GIT_SHA"
    docker image prune -f --filter "label=com.docker.compose.project=house-projects" >/dev/null || true
    exit 0
  fi
  sleep 2
done
echo "Not healthy after a minute" >&2
docker compose logs --tail 40
exit 1
