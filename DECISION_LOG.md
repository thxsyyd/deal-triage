# Decision Log

Kept as decisions were made during the build. Requirements and acceptance
criteria live in [SPEC.md](SPEC.md); how AI was used and checked is in
[AI_LOG.md](AI_LOG.md).

## The user and the problem, in my own words

Maya buys houses to flip and to rent, gets about 40 off-market listings a week,
and has ten minutes to choose three to visit. Most listings were never deals,
and the ones that are good for a flip are mostly not the ones that are good for
a rental. Success is opening the page and, inside a minute, trusting why three
houses are on top and the rest are not.

## Five decisions I made

**1. Filter first, rank second (product).**
- Options: a sortable table of every metric; a single 0 to 100 score; a pass/fail gate per strategy, then a ranking.
- Why: before any UI I checked the seed data. Only 8 of 30 clear the 70% rule, and the flip top 3 and rental top 3 share one house. A table makes her do the triage; a single score hides why. So the page opens on what passes, says in one sentence why each card passed or failed, and folds the rest away, closest miss first.

**2. Why the ranking works the way it does (product).**
- Options: one blended formula for both strategies; or the yardstick each kind of investor already uses.
- Why: a flipper and a landlord measure different things, so each strategy gets its own gate and its own order.
  - *Flip* passes when the asking price is at or under 70% of ARV minus repairs **and** profit after buy closing, holding and selling costs is positive. It ranks by how far under that ceiling the price sits, because that cushion is what protects a flip when the estimates turn out wrong. Profit breaks ties.
  - *Rental* passes when cash flow after the mortgage is positive **and** DSCR is at least 1.25, the floor a lender applies. It ranks by cash-on-cash, the return on the cash she actually puts in. DSCR breaks ties.
  - Pending listings that pass go after available ones, because she has three visits.
  - Every input is an editable assumption, so a ranking she disagrees with is one field away from one she agrees with.

**3. Math in the browser, validation shared with the API (technical).**
- Options: compute on the server and fetch results; or pure functions in the browser.
- Why: changing an assumption should re-rank 30 listings instantly, with no round trip. `finance.ts` and `rank.ts` are pure functions with 84 tests of their own (101 across the suite); the API imports the same `normalizeAssumptions`, so the server never stores a value the UI would reject.

**4. A random id per browser instead of accounts (technical).**
- Options: email login; a demo account; an anonymous id kept in localStorage.
- Why: the challenge forbids a login wall, and a shared demo account would mix every reviewer's shortlist. The id is only identity; shortlist, dismissals, notes and assumptions live in Postgres, so they survive refresh and redeploy. The cost is that they do not follow her to another device.

**5. Vercel functions and Neon Postgres (hosting).**
- Options: Cloudflare Pages with D1, where I already had an account; Vercel with Neon.
- Why: the job's stack names PostgreSQL. Vercel runs the `api/` folder as functions from the same repo and deploy, and its Neon integration injects `DATABASE_URL`. Database and functions sit in the same region (Washington, iad1).

**Also: test the interface in a real browser, not only the logic (process).**
Unit tests cover the math; a separate agent drives the app in a real browser at the end of each phase, on desktop and phone width, typing with real key events. The proof that this matters: an input that could not accept 7.05 passed all 84 unit tests at the time and my own preview check, because I set whole values at once. A reviewer typing one key at a time found it in minutes. The last pass before the video is me on my own phone, because a headless browser cannot tell that a button feels wrong.

## Assumptions

- **The data is taken as given.** ARV, repairs and rent are estimates from the
  listing source; the product labels them as estimates and lets her change the
  rules around them, but does not second-guess the figures themselves.
- **30 listings, not 40.** The seed data has 30; the "40 a week" is the scenario.
  Nothing in the product depends on the count.
- **Duplex rent is for the whole building.** The data does not say; per-unit
  rent would make duplexes look far worse.
- **Opex on gross rent, not effective rent.** More conservative, and with 5%
  vacancy and 45% opex it matches the "50% rule" investors use as a sanity check.
  On P001 the difference is about $718 a year.
- **Flip ROI on an all-cash basis.** Hard-money terms vary too much to default;
  financing changes the size of a flip's return, not the order.
- **The 1% rule against price + repairs**, the stricter reading.
- **The 70% rule is capped at 85%.** Past that it stops leaving room for profit.

If these are wrong: whole-building duplex rent is the one most likely to move a
ranking; the rest only shift numbers by a few percent.

## What I cut

- **Side-by-side comparison.** The shortlist drawer shows each pick's verdict;
  a comparison table was an hour I spent on testing instead.
- **A map.** Location is not the decision here; the math is. It would also make
  this look like an earlier project of mine that answers a different question.
- **Accounts and cross-device sync.** See decision 4.
- **Comps or an ARV model.** No data for it; inventing it would be worse than
  saying so.
- **Financing for flips.** See Assumptions.
- **Client-side routing.** One page with cards that open in place needs no
  routes, so there is no deep link to a single listing.

Added late, at my request: **"Not for me"**. A listing can pass on the numbers
and still be wrong (a street she knows, a roof she has seen). Dismissing takes
it out of the ranking, is stored like the shortlist, and can be undone.

## What broke

- **First deploy never happened.** I refreshed the Vercel page before clicking
  Deploy, so the project existed with no build and the URL returned 404. Pushing
  a commit triggered the first production build through the Git integration.
- **The setup script would have failed on first run**: a semicolon inside a SQL
  comment split a statement in half. Caught by the reviewer before deploy.
- **Typing 7.05 into a rate produced 75.** Caught in a real-browser pass; details
  in the AI log.
- **Checked, not broken:** the API functions import with `.js` extensions under
  `"type": "module"`, and one reaches into `src/`; both load on Vercel. Data
  survives a redeploy: I wrote a row with a throwaway id, pushed, waited for the
  new build, read it back, then deleted it.

## Hosting and cost

Vercel Hobby and Neon Free: **$0 a month**. Each browser writes a few small rows,
and the listings endpoint is cached at the edge for 60 seconds, so reads rarely
reach the database.

At 1,000 people at once, the first thing to strain is the free Neon compute: it
sleeps when idle, so the first request after a quiet spell waits a second or two
to wake it, and a small free instance is the ceiling under sustained writes. The
Hobby plan is also for non-commercial use. A real launch means paid tiers for
both, plus rate limits on the write endpoints, which today accept any id.

## If I had one more week

1. **Let her correct the estimates per listing.** ARV and repairs drive every
   verdict and are the least reliable inputs; one wrong ARV can promote a bad flip.
2. **Compare the shortlisted three side by side and send them to an agent.** That
   is the step after triage.
3. **A weekly import with accounts.** New listings arrive every week; she should
   see what is new since last time, from any device.
