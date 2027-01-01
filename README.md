# House Projects

A private picture board of house projects for Boris and Mui. What it does and why is in `docs/PLAN.md`, how it looks in
`docs/DESIGN-SPEC.md`, and where the build stands in `docs/STATUS.md`.

## Layout

```
shared/   zod schemas and types used by both sides
server/   Fastify API, SQLite (data/house-projects.db), Claude
web/      React + Vite
e2e/      browser tests (Playwright)
design/   design rounds and the clickable prototype
docs/     plan, design, status
scripts/  deploy, backup and restore, browser tests, icons
```

## Develop

Needs Node 22 or newer.

```sh
cp .env.example .env && chmod 600 .env   # the app runs without the Claude token; only estimates need it
npm install
npm run build -w shared                  # server and web import the built shared package
npm run dev                              # API on 127.0.0.1:8340, web on localhost:5174
npm run seed                             # optional: the six projects with stand-in photos, only into an empty database
npm test
npm run e2e                              # browser tests, needs Docker; npm run e2e -- --project=phone -g "board"
npm run lint && npm run typecheck
npm run build && npm start -w server     # the built app, all on 127.0.0.1:8340
```

`GET /api/health` shows whether the database answers, and whether the Claude CLI is installed and has a token. It doesn't
call Claude. It answers 503 only when the database is broken, because the app works without Claude.

Migrations run when the server starts. Add new ones at the end of `server/src/db/migrations.ts`, and never edit an old one.

## Production

One container, `house-projects`, from the clone in `/home/boris/core/house-projects`. It listens on 127.0.0.1:8340 and Caddy serves it
at projects.meandfrenchie.com, at home and over Tailscale only. The database and pictures are in the Docker volume `house-projects_data`,
the settings in `.env` next to `compose.yaml`. Only `CLAUDE_CODE_OAUTH_TOKEN` has to be in there. It starts empty.

```sh
/home/boris/core/house-projects/scripts/deploy.sh                 # pull, build, restart, wait until healthy
cd /home/boris/core/house-projects && docker compose logs -f      # what it's doing
```

Open apps load a new version by themselves, once nothing is being typed, chosen or saved (`web/src/update.ts`).

### Backup and restore

`scripts/run.sh backup` runs every night from cron. It makes a folder in `backups/` with a copy of the database and its pictures, and
keeps the newest 14. Pictures that were in an earlier backup are hard links, so they take no extra room; copy the folders
with `rsync -H` to keep it that way. If it fails, it sends a message to ntfy `homelab`.

To go back to a backup:

1. `ls /home/boris/core/house-projects/backups` and pick one, for example `2027-01-15_041000`.
2. `/home/boris/core/house-projects/scripts/run.sh restore 2027-01-15_041000`. The app is down for a few seconds.
3. Look at the board. What was there just before is saved as `before-restore-…` (the newest two are kept). Restore that one to undo.

On a new machine: clone the repo, put back `.env` and the `backups` folder, run `docker compose build`, then step 2.

## How Claude is called

`server/src/ai/claude.ts` runs `claude -p` with web search as its only tool, in an empty folder with an empty home, signed in with
`CLAUDE_CODE_OAUTH_TOKEN` from `.env`. It stops the run if the CLI offers any other tool. `server/src/ai/estimate.ts` holds the instructions.
Results of the trial are in `docs/TRIAL-estimates.md`. To run one (each uses some of the Claude plan):

```sh
npm run trial -- "House Roof Insulation" --dry-run                 # shows what would be sent, calls nothing
npm run trial -- "House Roof Insulation"
npm run trial -- "House Roof Insulation" --house "Loft floor area=95 m²" --after data/trial/<earlier>.json   # re-estimate
```

Answers and the CLI's raw output go to `data/trial/`, which isn't in git.
