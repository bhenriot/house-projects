#!/usr/bin/env bash
# Browser tests against the built app on a throwaway database. The browsers run in Playwright's container, because
# this machine lacks the libraries they need. Extra arguments go to Playwright: scripts/e2e.sh --project=phone -g "drag"
# Screenshots and traces go to E2E_OUT (default: data/e2e, not in git).
set -euo pipefail
cd "$(dirname "$0")/.."
export PORT="${E2E_PORT:-8399}"
out="$(mkdir -p "${E2E_OUT:-data/e2e}" && cd "${E2E_OUT:-data/e2e}" && pwd)"

if curl -s "http://127.0.0.1:$PORT" >/dev/null; then echo "Port $PORT is in use" >&2; exit 1; fi
npm run build >/dev/null
node --import tsx e2e/server.ts &
server=$!
box="house-e2e-$$"
trap 'kill $server 2>/dev/null; docker rm -f "$box" >/dev/null 2>&1' EXIT
trap 'exit 130' INT TERM
for _ in $(seq 50); do curl -fs "http://127.0.0.1:$PORT/api/projects" >/dev/null && break; sleep 0.2; done

docker run --rm --name "$box" --network host --ipc host --user "$(id -u):$(id -g)" \
  -v "$PWD:/work:ro" -v "$out:/out" -w /work -e HOME=/tmp -e E2E_URL="http://127.0.0.1:$PORT" -e CI=1 \
  mcr.microsoft.com/playwright:v1.49.1-noble npx playwright test --config e2e/playwright.config.ts "$@"
