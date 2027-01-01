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

### Outcome

- **Chosen by Boris, 2027-01-01:** board A, House numbers. His condition: make clear which project a status belongs to.
- **Designer defaults.** Boris didn't comment on these, so they are not his decisions:
  - Number 1 is the same size as the others.
  - Numbers are shown as blue enamel plates.
  - A project without a picture gets the drawn house.

## D1b. Card fix and project page

Status: **waiting on Boris**. Page: `design/d1b/index.html`.

The problem: one-line titles kept room for a second line, which pushed the status away from its title and close to
the next picture. In both fixes, status and budget now follow the title directly, and all six projects still fit
on the first iPhone screen (390 × 844).

| Open decision | Options | Default |
|---|---|---|
| Card fix | 1: no card, wide space between rows. 2: one white card per project on pale blue | 2 |
| Project page | A as before. B's layout in A's look: large picture with the title on it, folding sections, cost scale | B's layout |
