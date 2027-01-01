# Status

## Done

- **B1** (2027-01-01): npm workspaces, database with its first migration, `/api/health`, noindex, README. The web app is only a placeholder page.
- **B2** (2027-01-01): estimates with web search, 8 real runs. Results in `TRIAL-estimates.md`. Boris finds the numbers believable.
- **B3** (2027-01-01): projects API, in `server/src/board/`. Every change answers with the whole board.

## Next

**B4**: pictures (upload, link, resize, main picture).

## Surprises and things to know

- Changes sent by another website open in the same browser are refused (`sec-fetch-site`), because there is no login.
- Setting a done project to another status puts it last. With `keepPlace: true`, for Undo, it returns to its old place.
- **Re-estimates must send the previous estimate**, or Claude may switch method and the cost jumps for the wrong reason. `estimateProject` takes it as `last`.
- **A correction must keep the name of the guess it corrects** ("Loft floor area", not "Roof area"). For B14: store it under the guess's own label.
- For B14: the house questions should ask whether the space under the roof is lived in. It changes the roof estimate about fourfold.
- For B13: round small costs to the nearest 5 or 10. One search result was a dead page, so a source link can fail.
- Two figures 20 to 25% apart can come from the same facts. Don't present a small change as news.
- The database itself refuses to let Claude write over a person's text or a cleared field (`who wrote it` is `empty`, `claude`, `person` or `cleared`).
  To use Claude's figure instead of one's own, set the field to `empty` first, in the same transaction.
- Added to the plan's tables: `project_facts`, for corrections that stay with one project.
- `/api/health` answers 200 with `ok: false` when Claude is missing, and 503 only when the database is broken. Kuma (B10) should decide which of the two it watches.
- `npm audit` reports 2 moderate issues in `glob`, which `@fastify/static` uses. There's no fix yet except an old major version. Trip Planner has the same dependency.
- The installable-app parts (service worker, icons) wait for B9. Vite runs on port 5174, so it can run beside Trip Planner's.
- The Claude CLI must not be older than what the flags in `claude.ts` need. Tested with 2.1.356. Repeat the trial's tool check after a major CLI update.
