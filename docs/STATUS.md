# Status

## Done

- **B1** (2027-01-01): npm workspaces, database with its first migration, `/api/health`, noindex, README. The web app is only a placeholder page.
- **B2** (2027-01-01): estimates with web search, 8 real runs. Results in `TRIAL-estimates.md`. Boris finds the numbers believable.
- **B3** (2027-01-01): projects API, in `server/src/board/`. Every change answers with the whole board.
- **B4** (2027-01-01): pictures, in `server/src/pictures/`. Checked with real iPhone 7 and 13 Pro Max HEIC photos and real links, also in
  `node:22-bookworm-slim`, the container production will use.
- **B5** (2027-01-01): colours, type, sheets, messages, name picker, board. Browser tests in `e2e/`, with Chromium and WebKit, on phone and desktop sizes.
- **B6** (2027-01-01): add project, and the project page with pictures, title, status, owner, description, costs, date and season.
- **B7** (2027-01-01): dragging cards, in `web/src/cardDrag.ts`. Without dragging: "Move to top" and "Move to position…" on the project page, and
  hidden "Move up" and "Move down" buttons on each card for VoiceOver. **Not tried on a real iPhone yet**; that needs the first release (B9).
- **B8** (2027-01-01): steps (add, tick, edit, who, by when, reorder, delete with undo), who's helping, and another name for the contractor, on the
  project page and in "Add more details".

- **B9, in the repo** (2027-01-01): installable app that opens offline, `Dockerfile`, `compose.yaml`, `scripts/deploy.sh`, backup and restore.
  Tried in a throwaway container: starts empty, HEIC and links, restart, restore over newer data and into an empty volume. Not live yet.
- **B9** (2027-01-01): live at projects.meandfrenchie.com, with Caddy, the nightly backup (04:20) and a tested restore in production.
- **B10** (2027-01-01): Homepage link done. Kuma monitor: Boris adds it by hand (homelab `TODO.md`).
- **B11** (2027-01-01): comments, and the red dot for the other person. Oldest first. Only the author can edit or delete.
- **B12** (2027-01-01): search, filters, sort and the Done view. All on the device (`web/src/find.ts`), so it also works offline.
- **B13** (2027-01-01): Claude fills empty fields of a new project, in `server/src/ai/` (`jobs.ts`, `worker.ts`). Projects from before get the button
  "Fill in with Claude"; nothing starts for them by itself. Tried once with the real Claude: 24 seconds, 3 searches.
- **B14** (2027-01-01): Settings with 11 house questions, corrected guesses, Re-estimate, price sources, in `shared/src/house.ts`, `server/src/board/house.ts`,
  `web/src/Settings.tsx` and `web/src/Claude.tsx`. Two real runs: a corrected attic area (80 to 95 m²) changed only the area in the sums (8 seconds, no
  search), and the next project used it (31 seconds, 3 searches).

- **Feedback from Boris** (2027-01-02): Claude's figures in parentheses, owner on the card, one filter (owner checkboxes, always visible); sorting and the
  status filter are gone.

## Next

Boris's findings from `IPHONE-CHECK.md`, and **B15**: polish with Boris and Mui on their own phones.

## Left out on purpose, and where it goes

Nothing is left for a later task.

- Searching ignores accents. It doesn't look in done projects. Opening the app again starts with everything shown in our own order.
- The project being added is kept on the device (local storage), so it survives the iPhone closing the app behind the camera.
- New words, not in the spec: "The projects didn’t load", "Check the connection to the house, then try again.".
- Giving a step a person or a date counts as editing it, so Claude's list becomes yours. Ticking doesn't.
- A step typed on the project page but not added is added when the page closes, like the spec asks for "Add".
- A cost that can't be read ("a lot") stays on screen with "That didn’t save. Try again."
- The phone menu holds "Done projects", "Settings" and "You are".

- A half-typed comment isn't sent when the page closes; it's kept on the device and is there again when the project is opened.
- Without a name picked on a device, the comment box is replaced by the two names. Comments are never sent to Claude.

- "Claude fills in only what you leave empty." shows under "Add more details", also when that's closed: most projects start with only a title.
- New words: "Claude is filling in what’s empty. You can carry on.", "Claude couldn’t finish this one.", "Claude: not realistic" under a cost it has no figure for.

## Surprises and things to know

- **Guesses**: a list, not one line as in the prototype, because Claude makes up to 8. Whether one is about the house or the project is Claude's own judgement.
- The same thing said twice (a question in Settings and a corrected guess): the last time counts. "Not sure" isn't sent.
- "Fill in with Claude" for a description doesn't touch the costs, so it also doesn't use up a correction: "The costs still use…" stays.
- A re-estimate that didn't search keeps the sources of the one before, because it keeps its prices.
- **What Claude gets**: title, description, steps, answers, corrections, its own last estimate and the town. Not comments or pictures. Names, email, our domain and street addresses like
  "12 rue Neuve" are taken out first (`scrub` in `estimate.ts`); an address written in another way can get through, so Settings asks to leave it out.
- **Claude's jobs**: one at a time. A failure is tried again after 5 minutes and after an hour, then only when asked ("Try now"). A usage limit makes all
  jobs wait until Claude says it's over; that isn't a failure, but after 20 times in a row it stops too. A restart picks up the interrupted job.
- Claude's own figures are in `estimates`, not rounded. They're rounded up only on the way into a project, so never twice.
- Without a Claude token nothing starts for new projects, and the button answers "Estimate later".
- News from the server waits while someone is in that field, even if they haven't typed yet.

- `server/test/fixtures/first-release.db` is a database made by the first live version. `upgrade.test.ts` checks that every new version opens it unchanged.
- **HEIC**: `sharp` can't decode iPhone photos, so `libheif-js` (WebAssembly, nothing to install) does it in a separate thread. About 1.3 s for a 12 megapixel photo.
- Pictures are kept as WebP: a full size (at most 2000 px) and a card size. The original isn't kept.
- A picture is sent first and given to a project after. Ones never used are removed after 7 days. Pictures of a deleted project go after 30 days (at start and daily).
  A picture deleted from a project that still exists stays on disk; nothing removes those yet.
- Playwright has no real touch input for WebKit, so dragging by touch is tested in Chromium only. WebKit covers mouse, taps and keyboard.
- Links: Pinterest and Castorama worked, IKEA and Leroy Merlin's home page gave no preview picture. Only ports 80 and 443 are allowed.
- A link can't reach private addresses. It could reach a device at home that has its own public IPv6 address and answers on port 80 or 443; the router's firewall doesn't stop the server itself.

- Changes sent by another website open in the same browser are refused (`sec-fetch-site`), because there is no login.
- Setting a done project to another status puts it last. With `keepPlace: true`, for Undo, it returns to its old place.
- **Re-estimates must send the previous estimate**, or Claude may switch method and the cost jumps for the wrong reason. `estimateProject` takes it as `last`.
- **A correction keeps the name of the guess it corrects** ("Loft floor area", not "Roof area"): with another name Claude may ignore it.
- One search result was a dead page, so a source link can fail.
- Two figures 20 to 25% apart can come from the same facts. Don't present a small change as news.
- The database itself refuses to let Claude write over a person's text or a cleared field (`who wrote it` is `empty`, `claude`, `person` or `cleared`).
  To use Claude's figure instead of one's own, set the field to `empty` first, in the same transaction.
- Added to the plan's tables: `project_facts`, for corrections that stay with one project.
- `/api/health` answers 200 with `ok: false` when Claude is missing, and 503 only when the database is broken. Kuma (B10) should decide which of the two it watches.
- `npm audit` reports 2 moderate issues in `glob`, which `@fastify/static` uses. There's no fix yet except an old major version. Trip Planner has the same dependency.
- Vite runs on port 5174, so it can run beside Trip Planner's.
- **Offline**: the service worker keeps the app and pictures, never the board. The board's last copy is in local storage, and shows only when the server
  doesn't answer, always with the offline message. All card pictures are kept on the device, and the last 60 full-size ones.
- "Offline" also means: connected, but the server can't be reached. The app tries again every 10 seconds.
- **Memory**: the container uses 50 to 330 MB. Converting a 48 megapixel HEIC peaks near 600 MB, and the largest allowed (100 megapixels) near 1.05 GB.
  The limit is 1.5 GB, which leaves room for the Claude CLI beside a normal photo.
- After changing `web/public/icon.svg`, run `node scripts/icons.mjs`.
- The Claude CLI must not be older than what the flags in `claude.ts` need. Tested with 2.1.356. Repeat the trial's tool check after a major CLI update.
