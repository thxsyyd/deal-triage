# Deal Triage

Out of 40 listings a week, the three worth a site visit, picked in ten minutes, with the math shown.

- **Live:** https://deal-triage-gamma.vercel.app (no login; each browser keeps its own shortlist)
- **Track:** 1, Investor Marketplace
- **Video walkthrough:** https://youtu.be/Zrhcx8vkiU4 (4 min 27 s, captions available)

## The problem

Maya invests in both fix-and-flips and rentals. She gets about 40 off-market
listings a week and has ten minutes to choose three to visit. That is fifteen
seconds a listing, and most of them were never deals: in the seed data only
8 of 30 clear the 70% rule. A flipper and a landlord also want different
houses; their top threes share one property. And ARV, repairs and rent are
estimates, so a single score with no reasoning is not something she can trust.

## What I built

1. **Open the site.** A first visit starts on Flip (later visits remember the last strategy), with the week already triaged:
   "30 in · 8 pass as a flip". Passing listings are ranked; the 22 that fail
   sit collapsed at the bottom, closest miss first.
2. **Switch to Rental.** A different 13 pass, ranked by cash-on-cash.
3. **Read a card.** One sentence says why: *Asking $36,000 under the 70%
   ceiling*, or *DSCR 1.02, under the 1.25 lender floor*. Pending listings are
   tagged and ranked after available ones.
4. **Show the math.** Every figure on one line with its formula and the
   assumption it used, so any number can be checked by hand.
5. **Change an assumption.** Typing 6% selling cost or a 7.5% rate re-ranks
   everything at once and saves. Out-of-range input says why and changes nothing.
6. **Star three.** The shortlist keeps a note per house and survives refresh
   and redeploy. A fourth pick is allowed, with a nudge.
7. **"Not for me."** A house can pass on paper and still be wrong. Dismissing
   takes it out of the ranking (and off the shortlist), with Undo, and it stays
   dismissed across visits until restored from the bottom of the page.

## Key decisions

Full reasoning, alternatives and what I cut are in [DECISION_LOG.md](DECISION_LOG.md). The three that shaped the product:

1. **Filter first, rank second.** Came from checking the data before writing UI: 73% of the week fails basic math.
2. **Two strategies, two sets of metrics.** Flip on margin under the 70% ceiling and profit; rental on cash-on-cash and DSCR.
3. **Every number explains itself, every assumption is editable.** Estimates are labelled as estimates.

Requirements and acceptance criteria: [SPEC.md](SPEC.md). Build plan: [PLAN.md](PLAN.md). Why the ranking formula is what it is: decision 2 in the decision log.

## Architecture

| Part | Choice | Why |
|---|---|---|
| Front end | React 19, TypeScript, Vite, plain CSS | What I ship fastest in; no component library to fight on a 24-hour clock. Colours (charcoal and gold) and type (Source Sans) follow New Western's public site so the tool would sit naturally beside their portal; no logo or name is used, and gold only carries text in darker shades that meet WCAG AA contrast |
| API | Vercel serverless functions in `api/` (Node, TypeScript) | Same repo, same deploy, no separate server |
| Database | Neon Postgres via the Vercel integration | The job's stack names PostgreSQL; free tier, same region as the functions (iad1) |
| Math | `src/lib/finance.ts`, `src/lib/rank.ts`, pure functions | Runs in the browser so an edit re-ranks instantly; the API reuses the same validation |
| Identity | Random UUID per browser in localStorage | The challenge forbids a login wall; the data itself lives in Postgres |

Cost: $0 a month on Vercel Hobby and Neon Free.

## Running locally

Front end only, against the live API (quickest):

```bash
git clone https://github.com/thxsyyd/deal-triage.git
cd deal-triage
npm ci
npm run dev                   # http://localhost:5173, /api proxied to the deployed site
```

This reads and writes the production database under a random id for your
browser. To use your own database instead:

```bash
cp .env.example .env          # set DATABASE_URL to your Postgres connection string
npm run db:setup              # creates tables, loads the 30 listings; safe to re-run
npx vercel dev                # runs the front end and the api/ functions locally
```

`API_ORIGIN=<url> npm run dev` points the dev proxy at any other deployment.
Environment variables (names only): `DATABASE_URL`.

## Deploying

1. Import the GitHub repo in Vercel. It detects Vite; no build settings to change.
2. In the project, **Storage → Create Database → Neon**, connected to the project.
   This injects `DATABASE_URL` into the functions.
3. Put the same connection string in a local `.env` and run `npm run db:setup`
   to create the tables and load the listings. Run it again whenever
   `db/schema.sql` gains a table; it only creates what is missing.
4. Every push to `main` deploys to production and runs CI.

## Tests

```bash
npm test
```

105 tests, run on every push by GitHub Actions. They cover the finance math
(amortization pinned to published mortgage tables, every flip and rental
figure on a hand-checked property), ranking and verdict text on the seed data
(expected ids from an independent script, not from this code), rounding edges
where the text could contradict pass/fail, assumption validation, and the
client id, the ordered save queue, and dismissals.

## AI usage

Built with Claude Code as a pair, with a second agent as an independent
reviewer after every two slices. What the AI got wrong and how it was caught:
[AI_LOG.md](AI_LOG.md) (one page), with every entry in [AI_LOG_DETAILS.md](AI_LOG_DETAILS.md). AI history: [Claude Code, condensed](docs/ai-history/claude-code-build-transcript-condensed.md) and [a separate assistant used for research and review](docs/ai-history/separate-ai-assistant-summary.md).

## Known limitations

- The shortlist, dismissals and assumptions belong to one browser. Clearing storage or switching devices starts fresh.
- No links to a single listing; cards open in place.
- Shortlisted listings cannot be compared side by side in a table.
- ARV, repair and rent figures are taken as given. There is no comps model behind them.
- Flip returns assume an all-cash purchase; hard-money financing is not modelled.
- The seed data has some odd rows (a 4-bed, 3-bath duplex of 872 sq ft). They are shown as received, not corrected.
