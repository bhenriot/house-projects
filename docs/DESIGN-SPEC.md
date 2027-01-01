# Design spec

For whoever builds the app. The reference is `design/d3/index.html`: if this page and the prototype disagree, the prototype wins.
Reasons and decisions are in `DESIGN.md`. Dark mode, dragging cards and offline are decided. The picture carousel and dragging steps are waiting for Boris to try them.

Don't copy the black "Prototype" strip, its drawer, the `--st` variable (44px, set it to 0) or the simulated Claude code.

## Colours

| Token | Use | Light | Dark |
|---|---|---|---|
| `bg` | Page background | `#dfe7f5` | `#0d1426` |
| `card` | Cards, pages, sheets, fields | `#ffffff` | `#19233b` |
| `tint` | Cost boxes, status pill, notes | `#e9effb` | `#243150` |
| `ink` | Text, section rules | `#14203a` | `#eef2fb` |
| `soft` | Secondary text | `#46526b` | `#b0bbd3` |
| `line` | Thin dividers, decoration only | `#dbe1ec` | `#33415f` |
| `field` | Borders of fields, chips, checkboxes | `#717d98` | `#7c8cb0` |
| `blue` / `onblue` | Main buttons, chosen chips | `#1f3f96` / `#ffffff` | `#3a60c8` / `#ffffff` |
| `link` | Links, icons, focus ring | `#1f3f96` | `#a9c0ff` |
| `plate` | Number plate, white text | `#1f3f96` | `#2a4fb3` |
| `red` | Delete, errors | `#b3151c` | `#ff9a9a` |
| `dot` | Unread dot, 3px white ring | `#d9202a` | `#ff4d55` |
| `bar` / `onbar` | Messages and notices | `#14203a` / `#ffffff` | `#eef2fb` / `#14203a` |
| `hl` / `onhl` | Search match | `#ffe48a` / `#14203a` | same |
| `dim` | Behind pages and sheets | `rgb(12 22 48/.55)` | `rgb(3 6 14/.68)` |
| `shade` | Card shadow | `0 1px 3px rgb(20 32 58/.28)` | `0 1px 3px rgb(0 0 0/.5)` |
| `lift` | Lifted card, panel, message | `0 14px 34px rgb(12 22 48/.42)` | `0 14px 34px rgb(0 0 0/.7)` |
| `sky` `hill` `wall` `roof` `ground` | Drawn house | `#b9cdf3` `#8fade6` `#f4f7fe` `#1f3f96` `#14203a` | `#22335c` `#2e477f` `#c9d6f3` `#4a6fd6` `#0a1020` |

The mode follows `prefers-color-scheme`. There is no switch in the app. Photos are never dimmed or recoloured.

## Type

Barlow 400, 500, 600 and 700, falling back to `"Arial Narrow", Arial, sans-serif`. Host the font with the app so it works offline.
Body is 17px, line height 1.4. Letter spacing is -.01em on the app and project titles only.

| Text | Phone | Desktop, if different |
|---|---|---|
| App title | 25/700 | 30 |
| Card title, line height 1.18, at most 3 lines | 17/600 | 23 |
| Card status and budget | 15/400, budget 600 | 19 |
| Plate on a card | 25/700 | 36 |
| Plate on the project page | 38/700 | |
| Project title, line height 1.1 | 31/700 | |
| Budget on the project page | 22/700 | |
| Section heading | 20/700 | |
| Sheet title, page title | 21/700, 22/700 | |
| Title field when adding | 29/700 | |
| House question | 29/700 | 22 |
| Cost figure | 30/700 | |
| Main button, menu row | 18/600, 18/500 | |
| Chip | 16/500 | |
| Hints, dates, figure labels | 15/400 | |

Fields are never under 16px, or iOS zooms in.

## Sizes

| | Phone | 600px and up | 1000px and up |
|---|---|---|---|
| Columns on the board | 2 | 3 | 3 |
| Grid gap | 12 | 16 | 24 |
| Side padding | 12 | 12 | 40 |
| Picture ratio on a card | 177:148 | same | 384:246 |
| Plate on a card | 42x42, 8 from the corner | same | 58x58, 12 from the corner |
| Header | 56 high, icons | same | search field, text links, Add button |
| Project | full screen | 640 wide, centred | panel, up to 1100 wide, two columns |
| Main picture | 84% of the width, at most 330 high | same | 400 high |
| Sheet | from the bottom, full width | 440 wide, centred | same |

- Content is at most 1280 wide. Add the iPhone safe areas to all edge padding.
- Corners: card 10 (12 on desktop), settings box 12, panel 14, sheet 18 on top or 14 when centred, field, button and chip 8, plate 6, pictures in the strip 5.
- Touch targets: icon button 50, button over a picture 46, main button 50, row 50, menu row 52, field 48 to 50, chip and text link 44.
- Borders: 1.5 on fields and chips, 2 on checkboxes and above a section, 1 for dividers.

## Components and states

**Card.** Whole card is one button. Picture, plate, title, then status on the left and budget on the right (side by side on desktop).

- No picture: drawn house. Very pale picture: a 1px `line` at the picture's bottom edge keeps it separate.
- Budget: `€4k–9k` with two figures, `~€120` with one, "Estimating" with a pulsing clock, "Estimate later" when Claude failed, "No budget".
- Money: under 1,000 in full, from 1,000 as `k` with at most one decimal.
- Unread comment: 16px red dot, top right. It clears when the project opens, for that person only.
- Done: tick on the plate instead of a number.
- Search match outside the title: one extra line, such as `Step: “…beams for damp and **wood**worm”`.

**Status mark.** Circle: empty for Idea, half full for Planned, full for Doing, full with a tick for Done. Always with the word.

**Chip.** White with a `field` border, or `blue` when chosen. Tapping a chosen season, helper or answer clears it.

**Project page.** Order on the phone: picture, strip of other pictures and "+", title, status and budget, people, description, steps, cost, comments, when.
On desktop the left column has picture to description plus when, the right column has steps, cost and comments.

- Pictures and steps have their own parts below.
- Back and "…" float over the picture. Once the picture has scrolled away they sit in a solid bar with the title.
- Title, description and costs are edited in place and saved when you leave the field. An empty title is not saved.
- Status, people, a step, adding a picture, when, and "…" open a sheet. Looking at pictures never does. Changes there save at once.
- More than 5 steps: show 4, then "Show N more steps". Dragging a step unfolds the list.
- If Claude answers while someone is typing, don't redraw the field they are in. Update it after they leave it.

**Picture carousel.** One row of full-width slides in the main picture area. Use native scrolling, no library.

- `scroll-snap-type: x mandatory`, `scroll-snap-stop: always`, `overscroll-behavior-x: contain`. The browser then keeps sideways swipes and page scrolling apart.
- It opens on the main picture, which is always the first one.
- Plate, back, "…" and the controls sit outside the scrolling row, so they stay put.
- Bottom right, 44px high, 6 apart: position ("2 / 3", in `bar` colours), "Make main" (not on the main picture), and a bin.
- "Make main" moves the shown picture to the front and stays on it. The bin removes the shown picture at once. Both offer Undo, which shows that picture again.
- Small pictures, 58x48: all of them, including the main one. The shown one has a 3px `link` ring with a 2px gap. Tapping one slides to it.
- "+" opens the add sheet. After adding, the carousel slides to the new picture.
- With a mouse: 46px previous and next buttons, halfway up the sides, hidden at the ends. Left and right arrow keys work anywhere on the project page except in a text field.
- One picture: only the picture and the bin. None: the drawn house, and tapping it adds a picture.
- If Claude answers during a swipe, don't redraw the carousel.

**Step row.** Checkbox, text, then a grip of six dots, 44 wide, in `soft`. No grip when there's only one step. When adding a project, a "×" sits before the grip.

**Cost box.** "Claude's figure" or "Your figure" under each amount. An empty one says "Add". Accept `1200`, `1,200`, `1.2k`, `€1200`.

**Who wrote it.** Keep this for description, steps and each cost: empty, Claude, a person, or cleared by a person.
Claude fills only "empty". A cleared one stays empty until someone taps "Fill in with Claude".
A re-estimate replaces Claude's own figures. For a person's figure it keeps theirs and shows the new one beside it with two buttons.

**Add.** Title has focus. Picture choices are Photo (Upload on desktop) and Link. There is no camera button: the iPhone asks "library, camera or files" itself (Boris, 2027-01-01; the prototype still has one). "Add more details" is closed by default.
The Add button sits in a fixed footer above the keyboard. Keep the draft if the screen is closed by mistake.
A step typed but not yet added is saved too. If everything is filled in, don't call Claude.

**Sheet.** Title, close button, content. One sheet at a time, above the page. Tap outside, close button or Escape closes it.

**House question.** Tap answers, then "In your own words", then Skip and Next. Next with nothing filled in counts as Skip.
On the phone: one question per screen with an 11-part progress line. On desktop: it opens in place, in the list.

**Message (toast).** 7 seconds with a button, 10 after deleting a project, 4 without a button. Only one at a time.
On the phone it's under the header on the board, and at the bottom on a page or sheet, above the footer if there is one. On desktop it's at the bottom.

## Dragging cards

Boris tried these timings on 2027-01-01 and wants them kept.

| | Value |
|---|---|
| Hold before a touch drag starts | 350ms |
| Finger movement that cancels the hold and scrolls | more than 8px |
| Mouse movement that starts a drag, no hold | more than 6px |
| Lifted card | scale 1.05 over 150ms, `lift` shadow |
| Its place on the board | empty outline, 2.5px `link` |
| Other cards moving aside | 180ms, ease-out |
| Dropping | 160ms, ease-out |
| Auto-scroll zone | 90px from the bottom, 90px below the header |
| Auto-scroll speed | up to 16px per frame, faster nearer the edge |
| Click ignored after a drop | 400ms |
| Vibration | 12ms. iPhone Safari doesn't support it |

- The card moves when the finger is over another card, not on a distance. All numbers change while you drag.
- Save once, on drop. If nothing moved, save nothing.
- Escape, a second finger or an interrupted touch puts the card back.
- Listen to `touchmove` with `passive: false` and block scrolling only after the card is lifted.
- Turn off text selection and the iOS long-press menu on cards (`-webkit-touch-callout: none`).
- The prototype's auto-scroll speed is per frame. In the app, tie it to time so a 120Hz screen isn't twice as fast.
- No dragging in Done, offline, or while searching, filtering or sorting. In that last case, the bar explaining why pulses twice.
- Without dragging: "…", then "Move to top" or "Move to position…".

## Dragging steps

Same on the project page and in "Add more details".

| | Value |
|---|---|
| Start | At once on the grip, no hold. The row lifts on touch and moves after 3px |
| Lifted row | `card` background, corner 8, `lift` shadow |
| Other rows moving aside | 180ms, ease-out |
| Dropping | 160ms, ease-out |
| Auto-scroll zone | 70px from the bottom, 70px below the title bar |
| Auto-scroll speed | up to 900px per second, faster nearer the edge |

- Only the grip has `touch-action: none`. Swiping anywhere else on a step scrolls, tapping the text edits it, and the checkbox ticks it.
- A shortened list unfolds when the drag starts. The hidden steps appear below, so nothing under the finger moves. The list stays unfolded until the project is closed.
- A row changes place when its edge passes the middle of the next one. It can't leave the list, and scrolling stops at the list's end.
- Rows slide with `transform` during the drag. Change the order and save once, on drop. Moving rows in the page mid-drag breaks pointer capture.
- Add up fractions of a pixel when auto-scrolling. Safari rounds `scrollTop` down, so slow scrolling would never start.
- Escape, a second finger or an interrupted touch puts the row back. Escape must not also close the page.
- Keyboard: up and down arrows on the focused grip move the step one place. Focus stays on that grip.
- Grip label: "Move “Clear out the attic”, step 1 of 7", described by "Drag it, or use the up and down arrow keys." After a move: "Step moved to 3 of 7".
- Reordering counts as an edit: Claude's steps become yours.

## Words

`X` is a title and `N` a number.

**Messages**

| When | Text | Button |
|---|---|---|
| Added | Added as number N | Move to top, unless N is 1 |
| Added with status Done | Added to Done | |
| Moved | X is now number N | Undo |
| Deleted | “X” deleted | Undo |
| Marked Done | Moved to Done | Undo |
| Brought back | Back on the board as number N | |
| Picture | Picture added / Picture removed | Undo after removing |
| Main picture changed | Now the main picture | Undo |
| Step or comment deleted | Step deleted / Comment deleted | Undo |
| House fact corrected | Roof area saved for future projects | |
| Project-only guess corrected | Saved for this project | |
| House fact removed | Roof area removed | Undo |
| Last house question | All 11 done. Thank you. | |
| Change tried offline | You’re offline, so this can’t be saved. | |

**Notices on the board**

- Offline: "You’re offline. You can look, but not change anything."
- Dragging off: "N of N shown. Dragging is off while you search." or "…while a filter is on." or "…while the order isn’t yours." Button: "Clear". Leave out the count when all are shown.

**Empty screens**

- Board: "No projects yet", "Add the first thing you want to do in the house. A title is enough.", button "Add project".
- Search: "Nothing found", "Try another word, or clear the filters."
- Done: "Nothing finished yet", "Projects you mark as Done move here."
- Done, with projects: "To bring one back, open it and change its status."

**Adding**

- Title placeholder: "What do you want to do?" Missing title: "Give it a title first."
- "Picture, if you have one", "Add more details", "Fewer details", "Claude fills in only what you leave empty."

**Claude**

- Working: "Claude is filling in what’s empty. You can carry on.", "Claude is writing this…", "Claude is writing these…", "Estimating".
- Suggestions: "Claude’s suggestion. Tap to change it.", "Claude’s suggestion. Tap a step to change it."
- Limit: "**Estimate later.** Claude has reached its limit for now. It tries again by itself." Button: "Try now".
- Failed: "**Estimate later.** Claude couldn’t finish this one. It tries again by itself." Button: "Try now".
- Something empty: "Fill in with Claude".
- Heading beside Cost: "Rough estimate" until all 11 house questions are answered or skipped, then "Estimate". Nothing when both figures are a person’s.
- Guesses, one per line, three at first: "Claude assumed roof area: 80 m²", "Change". "Show N more guesses". After a correction: "Roof area: 95 m², from you".
- In the correction sheet: "This is about the house, so it’s saved for future projects too." or "This stays with this project."
- After a correction: "The costs still use 80 m²." With several, or a long one: "The costs don’t use your corrections yet." Button: "Re-estimate". Then "Estimating again with 95 m²".
- New figure beside yours: "**Claude now says €10.7k** for a roofer. Yours is €8k." Buttons: "Use €10.7k", "Keep mine".
- "See the 3 price sources". Each source is a link that opens in a new tab. Below them, how Claude worked out each cost. Without sources: "See how Claude got here".

**Picture from a link**

- While waiting: "Getting the picture…"
- Not a link: "That doesn’t look like a link. It should start with https://"
- Refused: "That site doesn’t share its pictures. Save the picture on your phone, then add it from your photos."

**Settings**

- "Who are you?", "For comments and the red dot, on this device only." First visit: "You choose once on each phone or computer. It’s for comments and the red dot."
- "N of 11 done. Estimates say “rough” until you’ve answered or skipped the rest.", button "Answer the other N". After that: "All 11 done. Estimates no longer say “rough”."
- "In your own words", "Use this alone, or with an answer above. Claude gets your answers for its estimates, so leave out your street address."
- "Learned from your corrections", "Claude uses these in every new estimate." Empty: "When you correct a guess about the house, it’s kept here."
- The 11 questions, their answers and examples are in `shared/src/house.ts`. The prototype has 10; "Is the space under the roof lived in?" was added later.

**Nothing set:** "No owner yet", "No date", "Add a description", "Add a step", "Add a comment".

**Not in the prototype, needed in the app**

- Saving fails while online: "That didn’t save. Try again." Button: "Try again". Keep what was typed.
- Picture can’t be read or is too big: "That picture didn’t work. Try another one."

## Accessibility

- Measured contrast, lowest pair: body and secondary text 6.3 light and 6.7 dark, button text 9.5 and 5.7, error text 6.9 and 7.7, field borders 3.3 and 4.6.
- Focus ring: 3px `link`, 2px away. On a card it goes round the whole card.
- Card label: "1. House Roof Insulation. Planned. €4k–9k. New comment". Every icon button has a label that says what it does.
- A page or sheet is a dialog with a name. What’s behind it is `inert`, Tab stays inside, Escape closes it, and focus goes back to where it was.
- The carousel is a named region. Moving to another picture announces "Picture 2 of 3".
- Messages are announced politely. Drag results and "Estimate ready for X" are announced too.
- Status is never shown by colour alone.
- With reduced motion: no pulsing, cards, steps and pictures jump into place, scrolling isn’t smooth.
- Nothing scrolls sideways at 360px. Pinch zoom stays on.

## Left to the developer

- Give every project its own address, so the iPhone back gesture closes a project instead of leaving the app. The prototype doesn’t do this.
- Use `visualViewport` to keep footers above the iOS keyboard, then check it on a real iPhone.
- Check on a real iPhone that swiping back from the left edge doesn't clash with the carousel.
- VoiceOver on iPhone has no arrow keys. Add "Move up" and "Move down" there as hidden buttons beside the grip, shown only to screen readers.
- Prototype photos are stand-ins. Don’t ship them.
