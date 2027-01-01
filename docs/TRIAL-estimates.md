# Trial: can Claude estimate our projects?

Run on 2027-01-01 with Claude Sonnet and web search, on Boris's plan. Place given: Lodève, Hérault. 8 runs, all of which
returned a valid answer the first time. Rerun one with the commands in `README.md`; every run uses some of the plan.

**Short answer:** good enough to build on, as rough figures for comparing projects. The sums are right and the
prices are mostly in the sources. The weak spot is *which job* Claude thinks it is, not the prices.

## The estimates

Costs include VAT. Nothing was known about the house in the first three.

| Project | DIY | Contractor | Main assumptions |
|---|---|---|---|
| House Roof Insulation | €1,300 | €2,200 | 80 m² unused loft, glass wool blown onto the loft floor |
| Fix Kitchen drawers | €68 | €190 | 2 drawers with worn runners, 1.5 hours of work |
| Extend house for Laundry room | none: structural work | €23,000 | 8 m², concrete block, flat ground, drains close by |
| House Roof Insulation, told "roof area 95 m²" | €3,600 | €8,100 | 95 m² of *sloping roof*, insulated from inside with new plasterboard |

## Does correcting a guess change the result?

Yes, but the first try showed a problem. The last row above isn't a bigger version of the first row. Claude switched to
another job, which costs about four times as much. Most of the change had nothing to do with the correction.

So a re-estimate now also gets the previous estimate, with the instruction to keep its method and prices:

| Re-estimate of the first row | DIY | Contractor | What happened |
|---|---|---|---|
| Told "roof area 95 m²", keeping only the earlier guesses | €1,100 | €2,000 | The correction was ignored without a word, and the prices drifted |
| Told "**loft floor area** 95 m²", keeping the whole estimate | €1,500 | €2,600 | Right: 95 x €25 + €200. Only the area changed |
| Told "roof area 95 m²", keeping the whole estimate | €1,300 | €2,200 | No change, and it says why: the roof is larger than the loft floor under it |

- Correcting the guess on screen works exactly as intended. The correction must keep the guess's own name.
- The explanation in the last row is fair in principle, but it looks worked backwards to arrive at 80 m² again.
- The same question asked twice with no facts gave €1,300 and €1,000 for DIY, and €2,200 both times for a contractor.
  Differences of 20 to 25% mean nothing.

## What looks doubtful

- **Roof: the method is a guess that changes everything.** About €2,200 if the loft is unused, about €8,000 if the
  slopes are insulated. The app should ask whether the space under the roof is lived in. None of the 10 house questions does.
- **Roof, €2,200 for a contractor is on the low side.** €25 per m² matches the price guides (18 to 35). One of the pages found
  quotes official figures from 2018 with a middle value of €40 before VAT.
- **Roof, DIY mixes products.** The bag price is for one brand, and the area per bag for another.
- **Sloping roof, DIY €3,600 is probably too low.** It uses €14 per m² for glass wool. The page it cites lists that price for
  loft rolls, and €22.59 for the kind made for slopes.
- **Laundry room, €23,000 is probably too low.** It uses €2,500 per m² from a local guide (1,800 to 2,800) and €3,000 for plumbing and electrics.
  Its own search also said that small extensions cost 15 to 20% more per m², and found one builder at €3,400 to 3,800. The estimate leaves out the
  development tax, a soil study and the plans.
- **Drawers:** plausible for what it assumed, but "fix" could mean anything from a loose screw to new drawers. Claude said so.
  A carpenter may charge a minimum above €190.
- **No prices are really local.** Most are national guides written by sites that sell quotes. Only the extension used a Hérault range.
- `€68` looks more precise than it is. The app should round small amounts to the nearest 5 or 10.

## Are the sources real?

- The 18 links Claude named were all in its own search results. The app drops any that aren't; that didn't happen here.
- 11 open normally. I checked the main prices on 7 of them, and found them: €18 to 35 per m² for blown wool, 4.8 m² per bag, €74 to 279 for hiring a
  blower, €1,800 to 2,800 for an extension in Hérault, €50 to 60 per hour for a carpenter.
- 6 block automated visits (Leroy Merlin, Bricoman, Travaux.com), so **their prices are not checked**.
- 1 is dead: the Novexia page on extensions now says the site is closed.
- Claude doesn't open the pages. It gets titles, links and a summary that a second Claude call writes from the search results.
  A price can be wrong or old in that summary, and the link then still looks right.

## Time and usage

| Run | Seconds | Searches | Tokens in | Tokens out | At API prices |
|---|---|---|---|---|---|
| 1. Roof | 23 | 3 | 55,013 | 5,298 | $0.20 |
| 2. Drawers | 21 | 2 | 38,309 | 3,628 | $0.13 |
| 3. Laundry room | 26 | 3 | 55,672 | 5,083 | $0.19 |
| 4. Roof, "roof area 95 m²" | 41 | 4 | 79,854 | 6,299 | $0.25 |
| 5. Re-estimate, guesses only | 24 | 2 | 39,231 | 4,262 | $0.14 |
| 6. Roof again, no facts | 27 | 3 | 55,549 | 5,403 | $0.20 |
| 7. Re-estimate, loft floor 95 m² | 8 | 0 | 3,443 | 1,193 | $0.02 |
| 8. Re-estimate, roof area 95 m² | 12 | 0 | 3,456 | 1,715 | $0.02 |

Tokens in include cached ones and the searches' own Claude calls, which are most of it. A re-estimate that needs no new price
costs about a tenth of a first estimate.

**What this says about the plan.** The CLI reports how full the plan's limits are. Over all 8 runs the 5-hour limit went from 28%
to 37%, and the weekly one stayed at 7%. That's at most about 1.5 points of the 5-hour limit per first estimate.

**What it doesn't say.**
- The percentages are rounded and cover everything on that account. Other Claude sessions were busy at the same time, so the real share is probably smaller.
- The dollar amounts are what the same work would cost through the paid API. They aren't charged, and they don't convert into a share of the plan.
- Anthropic can change the limits. Trip Planner uses the same token, so the two share them.

## What Claude can and can't do during a run

- The CLI lists its tools at the start of every run. All 8 listed web search and "return the answer", nothing else, and no MCP servers.
  If anything else ever appears, the app stops the run.
- Before the first real run, the CLI was pointed at a stand-in server on this machine to see exactly what it sends: our instructions, the project, the town,
  the date, and the system type. No name, email, address or domain. The list also held an inert CLI entry called "DeferredToolPlaceholder".
- It used the copied token, not the login on this machine: each run gets an empty home folder, and without the token the CLI answers "Not logged in".
- Names, email addresses and our domain are removed from typed text. A street address typed into a description is **not** recognised.

## Not tested

- Runs 1 to 4 used slightly earlier instructions than the final ones, and so did 5 and 6. The final ones were only run as re-estimates (7 and 8).
- Reaching the usage limit for real. The handling is tested with made-up answers.
- A web page that tries to give Claude instructions. The protection is that there's nothing for it to use.
