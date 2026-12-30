# AI log: full detail

The one-page summary is [AI_LOG.md](AI_LOG.md). This file keeps every entry as it
was written during the build, in order.

## Where the AI was wrong, entry by entry

**Decimal places on the amortization formula.** Not wrong in the end, but this
is the line I refused to take on trust. `M = P·r(1+r)^n / ((1+r)^n − 1)` is easy
to write and impossible to eyeball: a wrong monthly payment silently moves every
cash-on-cash number on the site and nothing looks broken. I pinned it to three
published mortgage-table values instead of to its own output.

**The 70% rule has a common wrong form.** `ARV × 0.70 − repairs` and
`(ARV − repairs) × 0.70` are both plausible-looking and only the first is the
rule investors actually use. On a $200k ARV with $30k repairs they differ by
$9,000. The test file pins the correct one at $110,000 so a later refactor
cannot quietly swap it.

**Extensionless import in the serverless functions.** I wrote
`import { db } from './_db'` in `api/`. `tsc` and Vite both resolve that, so the
local build and tests passed. But the package is `"type": "module"` and Vercel
transpiles each function file without bundling, so Node's ESM loader would look
for a file literally named `_db` and throw `ERR_MODULE_NOT_FOUND` in production.
Caught on a pre-push read of the API, before the first deploy; changed to
`./_db.js`, which TypeScript maps back to `_db.ts`. Lesson: a green local build
says nothing about the runtime's module loader.

### Caught by the independent reviewer (first review, before any deploy)

The reviewer re-implemented every formula in a separate script without importing
my module and recomputed all 30 listings: largest difference 3.6e-12, so the
arithmetic held. What it found was elsewhere, and more useful:

- **Setup script would have failed on first run.** `db/setup.mjs` split the
  schema on `;`, and a comment on line 1 contained a semicolon. The second
  "statement" began with bare English text, so `create table properties` would
  never run and everything after it fails. I had noticed this myself while
  writing the reviewer's brief and deliberately left it out, to see whether a
  reviewer without my hints would find it. It did, by running the split logic
  against the real file. Fixed twice over: removed the semicolon, and the
  script now strips comments before splitting.
- **Flip ignored buy-side closing costs while rental charged 3%.** Not a typo,
  an inconsistency between two functions, which no single-function test could
  see. It overstated flip profit by about 3% of price and flipped P002, P015
  and P020 from profitable to losing. Both strategies now share one
  `purchaseClosingPct`.
- **"Cap rate" was really yield on cost.** I divided NOI by price + repairs.
  The standard cap rate divides by purchase price; on P001 that is 8.82% vs
  10.23%. A reviewer checking the math would call mine wrong. Now both are
  computed and labelled separately.
- **Unit trap in the assumptions.** Mortgage rate was 7 while every other rate
  was 0.05. A user typing 5 for vacancy would have produced NOI of −$142k. All
  rates are now decimals, and `validateAssumptions` rejects out-of-range input
  instead of clamping it, so a typo is visible.
- **Three tests could not fail.** Mutation testing showed that swapping the
  cash-on-cash denominator, writing DSCR as cash flow over debt, or changing
  `>=` to `>` on the 70% rule all left 20/20 green. Added exact assertions for
  each, a boundary test at margin = 0, and regression tests on P001 and P021
  using the reviewer's independently computed values.
- **API errors were unhandled or leaky.** A missing env var crashed the function
  into Vercel's generic error page; `/api/health` echoed raw database errors,
  which can carry host names. Every handler now catches unexpected errors, logs
  details server-side only, and returns a plain 500 (503 from the health check).

Things it raised that I kept on purpose, with reasons in DECISION_LOG.md: opex
on gross rent rather than effective rent (conservative; with 5% vacancy it is
the "50% rule"), flip ROI on an all-cash basis, and the 1% rule read against
price + repairs.

### Second review, on the fixes

Same reviewer, asked to verify rather than trust my summary of the changes.
It ran the real schema through a local Postgres engine (pglite): the fixed
version builds all three tables and reseeds idempotently; the old version
fails with `syntax error at or near "everything"`, confirming the first
finding was real and not a guess. Mutation testing went from 3 of 3 known
mutants surviving to 21 of 24 caught. The three survivors were missing
boundary tests (DSCR exactly at the 1.25 floor, the 1% rule's denominator),
now added. It also caught a regression my own fix introduced: guarding
`years <= 0` let a term of 0.01 years round to zero months and divide by zero.
The guard now checks the month count.

### Live API review, after first deploy

A third pass by a reviewer agent against the deployed URL only, black-box,
about 130 requests with its own throwaway client ids, cleaned up afterwards.
Everything core held: upsert, per-browser isolation, 10 concurrent writes,
injection strings, no internal details in any error. It found edge cases I
then fixed: a 10,000-character property id reached the primary-key index and
returned 500 (now capped at 20 characters, 400); note length was counted in
UTF-16 units while Postgres counts characters, so 300 emoji were rejected as
over 500 (now counted by code point); per-user shortlist responses carried
Vercel's default `public` cache header (now `private, no-store`).
It also suggested an SPA rewrite for deep links; I left it out because the
plan has no client-side routes, and noted why in the decision log.

### Ranking module (T1)

Expected ids and counts in `rank.test.ts` come from a throwaway Python script
that re-derives every formula without importing the TypeScript, so the tests
compare the module with an outside answer. Writing that script surfaced a
product question the spec had not settled: P022, third in the rental ranking,
has status Pending and is probably already under contract. Left to Daisy
rather than decided in code.

### Review of T1 + T2: rounding edges

The reviewer matched my ranking against its own script across eight sets of
assumptions with zero differences, then went looking at the edges, which is
where the real bugs were:

- **The text could contradict the colour.** With the DSCR floor set to 1.15,
  P003 (DSCR 1.1494) showed "DSCR 1.15, under the 1.15 lender floor". The
  check used the raw number and the text used the rounded one. Pass/fail now
  uses DSCR at two decimals, the figure on screen; money is compared in cents.
- **Float noise.** 0.7 × ARV is not an integer for 7 of 30 listings, so a
  price exactly at the ceiling computed as $0.00000000001 over and failed.
- **Loosening the 70% rule could pass money-losing flips.** At 90%, seven
  "passing" flips lost money. Flip now also requires positive profit, and the
  rule is capped at 85%.
- **"Type 5 for vacancy" in my own acceptance criteria was wrong.** The UI
  shows percent, so 5 means 5% and is valid. AC5 now tests 500.
- 12 of 34 mutants survived, including hard-coding the DSCR floor, which is
  exactly what step 4 of the core flow relies on. Tests added for each.

Two tests I wrote for these fixes failed on first run, and both times the
code was right and my expectation was wrong: I had guessed P003 was the
closest rental miss (it is third; P017 is first), and my "loses money"
example actually made $9,600. Both expectations now come from the
independent script, not from memory.

### Review of T3 to T6: the front end in a real browser

The reviewer exported a fixed commit, ran it in headless Chrome against a mock
API (no writes to production), and checked every line of the breakdown against
its own Python for three listings, to the dollar. The math held. The input and
save path did not:

- **7.05 could not be typed.** Each valid keystroke changed the assumptions,
  which cleared the field's draft, and React rewrote "7.0" back to "7"; the
  next key produced "75". I had tested by setting whole values at once, which
  is exactly the path that hides this. Fixed by keeping the typed text until
  blur, then by switching to a text input: number inputs report half-typed
  values like "7." differently across browsers, and my own keystroke
  simulation hit the same trap, reading "" for "7." and saving 0% to the
  database before I noticed (cleaned up).
- **The UI and the database could disagree.** A failed load showed defaults
  silently, and the next edit overwrote the saved row with them; edits during
  loading were overwritten by the load; two saves could land out of order;
  an edit followed by a quick refresh was lost. Saving now goes through one
  small module, `lib/saver.ts`, with one request in flight, the latest value
  queued, a keepalive flush on page hide, and tests that release fake server
  responses out of order. Editing is locked when saved values fail to load.
- **Blocked storage minted a new id per request**, so a shortlist pick would
  vanish. The id is now kept in memory for the page.
- Smaller: DSCR in the breakdown used a different rounding from the verdict,
  rates were rounded on display (6.875% shown as 6.88%), the strategy switch
  claimed to be a radio group without the keyboard behaviour, and thirty
  "Show the math" buttons had the same accessible name.

### Full UI pass, two rounds

Daisy asked for an agent to click through every feature, not just review
code. It ran the latest commit against a local mock API (no production
writes), typed with real key events, and covered desktop and phone width,
keyboard only, and injected server failures. Round one found three things a
reviewer would hit:

- **AC5, run exactly as written, failed.** Typing 500 passed through 50,
  which is valid, so 50% applied and saved before the error appeared.
  An invalid keystroke now restores the value from before the field was
  touched.
- **Writing a note in the shortlist lost focus.** The drawer's mount effect
  depended on an inline `onClose`, so every parent render re-ran it and moved
  focus to Close; the next space closed the drawer.
- **Esc dropped an unsaved note.** Notes now commit on close and on page hide.

Plus nine smaller ones (no focus trap, a removal that a late note save could
undo, tap targets under 44 px, ambiguous copy). Round two confirmed the fixes
and caught one that was not fixed: scrolling to a card that moved into the
collapsed section ran before `<details>` had opened, so it scrolled to
nothing. It now scrolls after the render that opens the section, and only on
a strategy switch, because scrolling during an assumption edit carried the
input off screen. Verified both in the browser myself.

Known and left: while typing 500, the numbers show 50% for one keystroke
before reverting. That is live preview working as designed; nothing out of
range is ever kept.

### "Not for me", added after an external acceptance check

Built after a separate assistant's rubric pass pointed out that dismissing a listing was part
of the expected flow. The UI agent's pass on it found the happy path clean on
desktop and phone, and four problems that only show when the server fails or
for keyboard users:

- A failed dismissal put the card back but not the shortlist pick it had
  removed, so the pick and its note were lost. Failures now restore exactly
  what they took.
- A failed shortlist removal was swallowed, leaving a house both dismissed and
  shortlisted. Now it says so and shows the pick again.
- Undo re-added the pick even when undoing the dismissal failed. The pick now
  comes back only after the dismissal is really gone.
- Keyboard focus fell to the page after dismissing, and Undo was about 24 tabs
  away. Focus now lands on the same button of the next card.

It also caught a number in my own decision log: "finance.ts and rank.ts with
101 tests" when those two files have 84 and 101 is the whole suite.

### A phone regression I introduced, caught in the demo video

While restyling toward New Western's palette, I turned off the header's drop
shadow on phones with `box-shadow: none`. The charcoal band is painted edge to
edge by that same box-shadow, so on phones it stopped 12 px short of each side
and the title sat flush against its edge. My mobile check had looked for
horizontal scrolling, not for this. Daisy spotted it in a frame of the demo
video. Fixed by keeping the full-bleed shadow on phones and only dropping the
sticky position; verified at 390 px.
