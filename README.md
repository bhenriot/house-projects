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
