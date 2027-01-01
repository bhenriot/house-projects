#!/usr/bin/env bash
# run.sh backup          for cron: copy of database and pictures in backups/, 14 kept. Tells ntfy "homelab" when it fails,
#                        and Kuma when it works if ~/.house-projects-kuma holds a push key.
# run.sh restore NAME    stops the app, puts back backups/NAME, starts the app. What was there is saved first.
set -uo pipefail
cd "${HOUSE_DIR:-/home/boris/core/house-projects}" || exit 1
app=house-projects

case "${1:-}" in
  backup)
    out=$(timeout 15m docker compose exec -T "$app" node server/dist/cli.js backup /backups 2>&1)
    rc=$?
    echo "$(date '+%F %T') backup rc=$rc: $(tail -1 <<<"$out")"
    if [ $rc -ne 0 ]; then
      . "$HOME/.config/update-check.env" # NTFY_TOKEN
      curl -fsS -m 10 -H "Authorization: Bearer $NTFY_TOKEN" -H "Title: House Projects backup failed" -H "Tags: warning" \
        -d "$(tail -3 <<<"$out")" http://127.0.0.1:8210/homelab >/dev/null
      exit $rc
    fi
    if [ -s "$HOME/.house-projects-kuma" ]; then
      curl -fsS -m 10 "http://localhost:3001/api/push/$(cat "$HOME/.house-projects-kuma")?status=up&msg=ok&ping=" >/dev/null || true
    fi
    ;;
  restore)
    [ -n "${2:-}" ] || { echo "Which one?"; ls backups; exit 2; }
    docker compose stop "$app" || exit 1
    docker compose run --rm --no-deps -T "$app" node server/dist/cli.js restore /backups "$2"
    rc=$?
    docker compose up -d --no-build "$app" || rc=1
    exit $rc
    ;;
  *) echo "usage: run.sh backup | restore NAME" >&2; exit 2 ;;
esac
