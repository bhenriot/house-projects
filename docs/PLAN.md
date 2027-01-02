# House Projects: project plan

Status: **approved by Boris 2027-01-01**; design approved 2027-01-01, build in progress. Readers: Boris, then the Designer agent, then the Developer agent.

## 1. Why and for whom

Boris and Mui want to see their house projects as big pictures, in the order they care about, and keep them
up to date without effort. HomeWork's Projects page failed because it was **too much to fill in, too list-like and
ugly, and nobody used it**. HomeWork stays as it is; nothing is migrated.

**The rule that settles every trade-off:** easy to create, see and update beats complete. If a feature adds a field
someone must fill in, leave it out.

It works if:
- adding a project takes a title and one tap, on a phone
- the board can be understood at a glance, without opening anything
- Mui uses it without being shown how

Users: Boris and Mui only, equal rights, English, iPhone first, desktop too. One house, in Lodève (34700).

## 2. What it does

### Board
- Each card shows: main picture, title, status, budget range, position number, and a dot for unread comments.
- One shared order. Number 1 is the next thing to do. Drag to reorder; it must work with a thumb without
  fighting the scroll, and there must be a non-drag way too ("Move to top", "Move to position…").
- Layout is open: an even grid numbered from top left, or one column with large pictures. The Designer explores both.
- Statuses: **Idea** (default), **Planned**, **Doing**, **Done**. Done projects leave the board and stay viewable in a Done view.
- Search: title, description, steps, comments. One filter: owner, as checkboxes (Boris, Mui, Nobody, all ticked),
  always visible on the same line as search and settings. No sorting, no status filter (Boris, 2027-01-02).
- Each card shows its owner, if it has one (Boris, 2027-01-02).
- Dragging is on only with no search and every owner ticked, and the screen says why when it's off.

### Project
| Field | Rule |
|---|---|
| Title | The only required field |
| Main picture | One photo button (the phone offers camera or library), or a pasted link. Good-looking placeholder if none |
| More pictures | Like Norish: one big picture, more can be added, any can become the main one. On the project page they're a carousel you swipe in place, not a popup (Boris, 2027-01-01) |
| Description | Free text. Claude writes it if empty |
| Owner | Boris, Mui, or nobody yet |
| People involved | Boris, Mui, "Contractor"; the contractor label can be renamed per project. Plain text, no contact list |
| Steps | Checkbox + text, reordered by dragging (Boris, 2027-01-01), with a non-drag way too; optional person and due date, hidden until wanted. Claude writes them if empty |
| Budget | One DIY cost and one contractor cost, both editable. Claude estimates them if empty |
| Status | See above |
| Target date, best season | Optional, tucked away |
| Comments | By Boris or Mui, with date. Authors can edit and delete their own |

- **Adding**: title and optional picture, plus an "Add more details" link that unfolds every other field, all optional
  (Boris, 2027-01-01). Closed by default, so a title and one tap is still enough. Whatever is left empty, Claude fills in.
- Every field saves by itself when changed. There is no long edit form.
- Delete has an undo.

### Budget
- Shown as a range from the lower cost to the higher: DIY 10k and contractor 20k reads **€10k–20k**.
- If only one is known or realistic (few people build an extension themselves), show that one: **~€20k**.
- Claude's figures are in parentheses, each one on its own: (€4k–9k), or €4k–(9k) when only the 9k is Claude's (Boris, 2027-01-02).
- Costs are euros, VAT included.
- **Claude's figures are rounded up** (Boris, 2027-01-01): to the next €10 below €500, €100 below €5,000, €500 below €20,000,
  €1,000 above. A cost someone typed is never rounded.

### Claude fills in what's empty
- On save, Claude fills any empty description, steps, DIY cost and contractor cost. The project is saved and visible
  immediately; the rest appears later, marked as Claude's suggestion until someone edits it.
- **Claude never changes something a person wrote**, including text typed while it was working.
- A Claude suggestion that someone clears stays empty. "Fill in with Claude" brings it back on request.
- It searches the web for current prices around Lodève (Hérault), and keeps the source links.
- It never interrupts with questions. It guesses and shows the guess: "assumed 80 m² of roof".
- Correcting a guess offers **Re-estimate**. Costs never recalculate by themselves. Re-estimate replaces only costs
  that Claude wrote; for a cost someone typed, it shows the new figure next to it and lets them choose.
- **Corrected facts about the house are saved** ("roof area: 95 m²") and used for every later estimate. Facts about only
  that project ("compost bin: 1 m³") stay with the project.
- If Claude fails or the plan's usage limit is reached, the project works normally, shows "estimate later", and retries.

### Settings
- **About the house**: 11 questions, all skippable, each with ready-made answers to tap **and a free-text field to be more
  specific** (Boris, 2027-01-01; Claude reads both), plus the facts learned from corrections (viewable, editable, removable).
  Until it's filled in, estimates are labelled "rough".
  1. Year built, roughly
  2. Type: house or townhouse, detached or attached
  3. Living area (m²) and number of floors
  4. Wall material: stone, brick, block, other
  5. Roof type, area and current insulation
  6. Heating and hot water
  7. Garden or land area (m²)
  8. Access for deliveries: truck, van, or on foot only
  9. Near a protected monument or in a protected area: yes, no, don't know
  10. Is the space under the roof lived in? (Boris, 2027-01-01: it can change the roof estimate fourfold)
  11. What you're comfortable doing yourselves: painting, carpentry, plumbing, electrics, masonry
- **Who are you?** Pick Boris or Mui once per device. Used for comments and the unread dot. No passwords.

### Not in this version
Real spending and quotes, attachments, permit or grant reminders, links between projects, contractor contacts,
notifications, children's access, Household Finance or Immich links, anything from HomeWork. Don't design or build
these, and don't leave empty places for them.

## 3. Content for mockups and test data

Use these real projects, never lorem ipsum. Statuses, costs and pictures in mockups are made up; say so on the mockup.

House Roof Insulation · Extend house for Laundry room · Fix Kitchen drawers · Create a Compost system ·
Reorganize the Kitchen Pantry · Design the front door

They cover the hard cases: tiny and huge budgets, long titles, and projects with no obvious picture.

## 4. Design phase (Designer agent)

Boris approves each round before the next starts. Each round is one page he can open on his phone, with a
recommendation and a short list of decisions to make. Record decisions in `docs/DESIGN.md`.

**D1. Directions.** Three clearly different directions, each showing the board and one open project on iPhone, plus
the board on desktop. At least one is the numbered grid and at least one is the single column with large pictures.
They should differ in layout and character, not only colours.
*Boris decides: one direction, and what to borrow from the others.*

**D2. Main screens**, phone and desktop, in the chosen direction: board, project, add project, search and filters,
Done view, Settings.
*Boris decides: what's on the card, how a project opens, how adding works.*

**D3. Details**, as a clickable prototype: dragging on a phone; changing pictures; placeholder; Claude working, done and
failed; assumptions and re-estimate; comments and unread dot; empty board; offline message; dark mode yes or no.
*Boris decides: final approval. Ends with a handoff spec: colours, type, spacing, components, states.*

Check throughout: readable contrast, 44 px touch targets, text over pictures always legible, and everything
doable without dragging.

## 5. Technical decisions

- **Reuse Trip Planner's stack**: npm workspaces (shared, server, web), Fastify, better-sqlite3, zod, React, Vite, Vitest, installable PWA.
  Copy and adapt `server/src/ai/claude.ts` and `worker.ts` (job queue, waiting on limits, retry), the Dockerfile,
  `scripts/deploy.sh`, `scripts/run.sh`, and the service-worker update code in `main.tsx`.
- **Where**: dev in `~/Developer/house-projects`; production is a git clone in `~boris/core/house-projects`, container
  `house-projects`, `127.0.0.1:8340` (free on 2027-01-01), data in a Docker volume at `/data`.
- **Address**: `projects.meandfrenchie.com`, home network and Tailscale only. Copy the `@trips` Caddy block, including
  its "Forbidden" fallback. Home DNS already resolves the name.
- **Claude**: `claude -p` on Boris's plan with a `CLAUDE_CODE_OAUTH_TOKEN`, no API key. Trip Planner runs with no tools;
  here only web search is allowed. No file, shell or other tools, because web pages are untrusted text.
  Output is checked against a schema. Send the town, never the address or names.
- **Pictures**: stored in `/data`, resized to a card and a full size, location data stripped. A linked picture is copied, not
  hotlinked. For a web page link, use the page's preview image. Refuse links to private network addresses, and cap size and
  time. Some sites will refuse (Pinterest may); say so and offer upload. iPhone HEIC photos must work.
- **Access**: the name picker is a label, not security. The network restriction is the protection.
- **Two people at once**: fields save separately, so edits to different fields never overwrite each other. The board
  refreshes when the app returns to the foreground.

Data: `projects` (fields above, position, who wrote each fillable field: person or Claude), `pictures`, `steps`, `people`,
`comments`, `comment_reads`, `estimates` (costs, assumptions, sources, date), `house_facts`, `jobs`.

## 6. Build phase (Developer agent)

**Working rule.** One task at a time, in order. Each ends with tests passing, a commit, and an app that works. Before
each task, judge whether it fits in what's left of the session's usage; if usage can't be read, or there's doubt,
don't start it. Split any task that turns out too large. On stopping, update `docs/STATUS.md` with what's done, what's next and any surprise.
B1 and B2 don't depend on the design and may be done during it, if Boris agrees.

| # | Task | Done when |
|---|---|---|
| B1 | Scaffold, database, health check | `/api/health` is OK, tests run |
| B2 | Trial: Claude estimate with web search, run on 3 of the real projects | Costs, assumptions and sources come back in the schema; usage and duration per estimate noted in STATUS.md; Boris finds the numbers believable |
| B3 | Projects API: create, edit per field, order, delete and undo | Tests cover ordering and undo |
| B4 | Pictures: upload, link, resize, main picture | Works with an iPhone photo, an image link and a web page link; private addresses refused |
| B5 | Design foundations, name picker, board (view only) | Matches the D3 spec on phone and desktop |
| B6 | Add project, and the project screen with basic fields | A project can be added on a phone with only a title |
| B7 | Dragging and the non-drag move | Order survives reload; scrolling still feels normal on a real iPhone |
| B8 | Steps and people involved | Add, tick, reorder, rename "Contractor" |
| B9 | **First release**: Docker, Caddy, installable app, nightly backup of data and pictures | Live at the address; a backup has been restored once as a test |
| B10 | Homepage link and Kuma monitor | Tile shows healthy; Kuma is green on `/api/health` |
| B11 | Comments and unread dot | Dot appears for the other person only, clears on opening |
| B12 | Search, filters, sort, Done view | Dragging turns off with an explanation |
| B13 | Claude fills empty fields | Never overwrites a person's text (tested, including edits made while it runs); limits and failures handled |
| B14 | About the house, assumptions, Re-estimate, saved facts | A corrected roof area shows up in the next project's estimate |
| B15 | Polish with Boris and Mui on their own phones | Their list is fixed or consciously dropped |

The first release comes at B9, before the Claude features, so real use can steer the rest.

## 7. Risks

| Risk | What we do |
|---|---|
| Nobody uses it, like HomeWork | Title-only creation, early release at B9, Mui tries it before more is built |
| Estimates are wrong but look precise | Rounded figures, visible assumptions and sources, "rough" label; they're for comparing and planning, not for signing anything |
| Web search uses too much of Boris's plan | Measured in B2 before anything depends on it; estimates run only on save when empty, or on request |
| Dragging feels bad on a phone | Tried in the D3 prototype, tested on a real iPhone in B7, and there's always a non-drag way |

## 8. Needed from Boris

1. Approve this plan.
2. Approve D1, D2 and D3.
3. ~~Create the GitHub repo~~ Done 2027-01-01: `bhenriot/house-projects`.
4. ~~Claude token~~ Agreed 2027-01-01: reuse the token already set up for Trip Planner. Copy it between the `.env` files, never into git.
5. At B10: possibly add the Kuma monitor by hand, if it can't be done from here.
