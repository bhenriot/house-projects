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

Status: **decided by Boris on 2027-01-01**, with two changes. Page: `design/d2/index.html`.

What the page proposes:

- **Board:** search, filters and sort are behind the magnifying glass; Done, Settings and the name picker are in the menu. On desktop they are all in the top bar.
- **Project:** the page itself is the editor. Tapping status, people, a step, a picture or "When" opens a small sheet. The "…" button has Move to top, Move to position and Delete.
- **Add:** title, optional picture, one button. The new card appears at once and says "Estimating" where the budget will be.
- **Search, filter, sort:** all choices visible, no second level. Hidden projects don't change the numbers. A bar says why dragging is off and clears the filter.
- **Done:** same cards, with a tick on the plate. Changing the status brings a project back.
- **Settings:** name, ten house questions, facts learned from corrections.

### Decided by Boris, 2027-01-01

- **Card:** picture, number, title, status, budget, red dot. No owner.
- **Opening on desktop:** a panel over the board.
- **New project:** goes last, with "Move to top" right after saving.
- **House questions, changed:** "for house questions, I need to be able to input text to be more specific. Default answers but also freetext."
  Every question has tap answers and a text field. Either one is enough. Skip is one tap, and a skipped question counts as dealt with, so "rough" can go away without answering everything.
- **Adding, changed:** "For new projects, I want to be able to add all the details from the popup. Maybe add a link to expand optional fields?"
  The screen keeps title, optional picture and one button. "Add more details" opens every other field. It's closed by default, and Claude fills in only what's left empty.

Designer default he hasn't commented on: one house question at a time on the phone.

## D3. Prototype and spec

Status: **two things waiting on Boris**, the picture carousel and dragging steps. Final approval comes after he has tried them.
Prototype: `design/d3/index.html`. Developer spec: `docs/DESIGN-SPEC.md`. Picture credits: `design/d3/CREDITS.md`.

### Decided by Boris, 2027-01-01

- **Dark mode:** yes, it follows the phone.
- **Dragging cards:** feels right, keep the timings (hold for a third of a second).
- **Offline:** look only, no changes.
- **Pictures, changed:** "I would rather have a picture carroussel instead of a popup."
  The main picture area is now a carousel you swipe. "Make main" and a bin act on the picture being shown.
- **Steps, changed:** "Moving steps isn't intuitive. I'd rather be able to drag them."
  Each step has a grip that drags at once. Up and Down are gone. Arrow keys on the grip do the same.

| To try, waiting on Boris | Default |
|---|---|
| The picture carousel | As in the prototype |
| Dragging steps | As in the prototype |

Smaller choices made in D3:

- Comments read oldest first, with the box at the bottom. The D2 page had it the other way round.
- A shortened list of steps unfolds as soon as you drag one, so you can drop it anywhere. Showing all steps all the time would make long projects long to scroll.
- The bin removes the shown picture at once, with Undo instead of a question.
- Sort by cost puts the cheapest first, and projects without a budget last.
- Clearing a text or cost Claude wrote leaves it empty. "Fill in with Claude" asks again.
- Long titles stop after three lines on the card. The project page shows them in full.

Not checked yet: a real iPhone, including its keyboard and long press.

## Final approval

Boris approved the design on 2027-01-01, including the picture carousel and draggable steps. The trial estimates are
believable to him. Two additions: an 11th house question, "Is the space under the roof lived in?", and Claude's figures are
rounded up (rule in PLAN.md). The prototype shows neither; the build must. The reused Claude token is recorded in PLAN.md.
