# Decision Log

Filled in as decisions are made, not afterwards.

## The user and the problem, in my own words

*(to write)*

## Five decisions I made

### Test the interface in a real browser, not only the logic

- **Decision:** every phase ends with a separate agent driving the app in a
  real browser, on desktop and at phone width, typing with real key events.
  Unit tests cover the math and rules; the browser pass covers what Maya
  actually does.
- **Options:** unit tests only, which are fast and already run in CI; manual
  clicking by me; or a scripted browser pass by a reviewer that did not write
  the code.
- **Why:** this is a product for an investor, not a library. If the math is
  right but she cannot type a rate, the product is broken for her. The proof
  came early: an input that could not accept 7.05 passed all 84 unit tests
  and my own check in a preview, because I set whole values at once. A
  reviewer typing one key at a time found it in minutes. Browser tests are
  slower and more brittle, so they run at the end of each phase rather than
  on every push, and the last pass before the video is me on my own phone,
  because a headless browser cannot tell that a button feels wrong.

*(more to write)*

## Assumptions

Conventions I chose where investors disagree, kept after review:

- **Operating expenses on gross rent, not effective rent.** More conservative,
  and with 5% vacancy plus 45% opex it reproduces the "50% rule" investors
  already use as a sanity check. The difference on P001 is about $718 a year.
- **Flip ROI on an all-cash basis.** Flippers often use hard-money loans, but
  terms vary too much to default. All-cash ROI is comparable across listings;
  financing changes the size of the return, not the ranking.
- **The 1% rule read against price + repairs.** A house that needs $40k of work
  is not a 1% deal at its list price. This is the stricter reading.
- **Rental passes only with positive cash flow and DSCR ≥ 1.25.** Positive cash
  flow alone let 24 of 30 through, including one earning 0.23% cash-on-cash.
  1.25 is a common lender floor; with it, 13 pass.

- **The 70% rule is capped at 85%, and a flip must also make money.** The
  rule is a rough proxy for "leaves room for profit"; past 85% it stops being
  one, so I refuse the setting rather than show passing flips that lose money.

## What I cut

- **Client-side routing and the SPA rewrite that goes with it.** One page with
  cards that open in place needs no routes; a reviewer flagged that deep links
  would 404 without a rewrite, which is true and moot without routes.

*(more to write)*

## What broke

- **First deploy never happened.** I refreshed the Vercel page before clicking
  Deploy, so the project existed with no build. The URL returned 404 and
  GitHub showed no deployments. Fixed by pushing a commit, which triggers a
  production build through the Git integration.
- **Not broken, but checked, because it was the likeliest failure:** the API
  functions import with `.js` extensions under `"type": "module"`, and
  `api/assumptions.ts` reaches into `src/`. Both load on Vercel.
- **Persistence across redeploy (AC7):** wrote a shortlist row with a throwaway
  browser id, pushed, waited for the new build (front-end bundle hash changed),
  read the row back unchanged, then deleted it.

*(more to write)*

## Hosting and cost

*(to write)*

## If I had one more week

*(to write)*
