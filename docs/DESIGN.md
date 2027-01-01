# Design decisions

## D1. Directions

Status: **board A chosen by Boris on 2027-01-01**, with one fix. The card fix and the project page are in D1b below. Page: `design/d1/index.html`. Picture credits: `design/d1/CREDITS.md`.

| | Layout | How order shows | Best at | Drawback |
|---|---|---|---|---|
| **A. House numbers** | Even grid, 2 across on iPhone, 3 on desktop | Blue enamel number plates, read from top left | All six projects on one iPhone screen | Pictures are about half the phone's width |
| **B. Big pictures** | One column, each picture the full width | Top to bottom, with large numerals | Pictures look their best | Fewer than two projects visible at a time, long drags |
| **C. First is biggest** | Number 1 large, 2 and 3 medium, the rest small | Size, plus large numerals | "What's next?" at a glance | Looks like a list from number 4, and cards change shape when moved |

**Recommendation:** A for the board, with B's project page. A is the only one where every project and its order fit on
one iPhone screen, and it still works with twenty projects. Opening a project with a full-screen picture makes up
for the smaller pictures on the board.

### Decided by Boris, 2027-01-01

- **Board:** A, House numbers, with card fix 2: one white card per project on pale blue, holding picture, title, status and budget.
- **Project page:** A. Medium picture, title below it, plain open sections. He chose it over the Designer's pick, B's layout.

Designer defaults he hasn't commented on, so not his decisions: number 1 is the same size as the others, numbers are
blue enamel plates, and a project without a picture gets the drawn house.

## D1b. Card fix and project page

Status: **decided**, see above. Page: `design/d1b/index.html`. It compared two card fixes and two project pages.

## D2. Main screens

Status: **waiting on Boris**. Page: `design/d2/index.html`.

What the page proposes:

- **Board:** search, filters and sort are behind the magnifying glass; Done, Settings and the name picker are in the menu. On desktop they are all in the top bar.
- **Project:** the page itself is the editor. Tapping status, people, a step, a picture or "When" opens a small sheet. The "…" button has Move to top, Move to position and Delete.
- **Add:** title, optional picture, one button. The new card appears at once and says "Estimating" where the budget will be.
- **Search, filter, sort:** all choices visible, no second level. Hidden projects don't change the numbers. A bar says why dragging is off and clears the filter.
- **Done:** same cards, with a tick on the plate. Changing the status brings a project back.
- **Settings:** name, ten house questions, facts learned from corrections.

| Open decision, waiting on Boris | Default |
|---|---|
| What's on the card | Picture, number, title, status, budget, red dot. No owner |
| How a project opens on desktop | Panel over the board |
| How adding works | One small screen: title, optional picture |
| Where a new project goes | Last, with "Move to top" right after saving |
| House questions on the phone | One at a time |

Left for D3: drag feel, Claude failing or being late, the re-estimate flow, empty board, offline message, dark mode.
