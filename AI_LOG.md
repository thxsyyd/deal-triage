# AI Log

Kept live while building, not reconstructed afterwards.

## Tools I used

| Tool | What I used it for |
|---|---|
| Claude Code (Opus) | Pair work for the whole build: checking the premise, writing the finance module and its tests, UI, deploy |

## Three prompts that mattered

*(filled in as they happen)*

**1. "Before any UI, prove the two strategies actually rank differently."**
Rather than start on screens, I had the data checked first. If a flipper and a
landlord want the same three houses, the product has no reason to exist.
Result over the 30 seed listings: flip top 3 and rental top 3 share exactly one
property (P021); only 8 of 30 clear the 70% rule at all. That killed the
"sortable table" idea and turned the product into a filter that throws out 73%
of the week before ranking anything.

## Where the AI was wrong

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

*(more as they come up)*

## How I verified the work

- Amortization: three outside table values, not self-comparison.
- Flip and rental math: hand-computed a round-number property ($100k ask,
  $200k ARV, $30k repair, $2k rent) and asserted every intermediate figure.
- Invariants rather than just values: changing the mortgage rate must not move
  cap rate (it is a before-debt measure); an all-cash purchase must zero debt
  service; holding cost must scale with months.

## What I did without AI

- The product decision: filter first, rank second. It came from the data check,
  not from a model's suggestion.
- Choosing which two metrics matter per strategy, and deciding every assumption
  must be visible and editable on screen rather than buried in code.

## Full history

Linked before submission.
