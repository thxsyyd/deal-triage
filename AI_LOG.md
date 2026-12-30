# AI Log

One page. Every entry in full, in the order it happened: [AI_LOG_DETAILS.md](AI_LOG_DETAILS.md).

## Tools I used

| Tool | Used for |
|---|---|
| Claude Code (Claude Opus) | Pair programming for the whole build: data check, finance module, API, UI, deploy, docs |
| A second Claude Code agent, briefed separately each time | Independent reviewer and UI tester. Given the code and the spec, never the builder's conclusions; not allowed to edit files or write to production |
| A separate AI assistant | Reading the challenge, choosing a track, researching workflows, and a final acceptance check against the rubric. It did not write application code |

## Three prompts that mattered

My own words, translated from Chinese.

1. **"Remember to open a sub-agent for testing and verification."** From then on
   every chunk went to a reviewer that had not written it. It caught a setup
   script that would have failed on first deploy, a flip formula that ignored
   closing costs, and "cap rate" that was really yield on cost.
2. **"Did you open a small agent to UI-test every feature and click?"** I had been
   testing in a preview by setting whole values. The agent typed key by key and
   found that the acceptance test for bad input failed as written, and that
   writing a shortlist note lost focus and closed the drawer.
3. **"I had another assistant find a few well-starred repos to standardise our workflow; pick one."**
   We took the skeleton of GitHub's Spec Kit: a one-page spec with acceptance
   criteria, a plan reviewed before UI code, small slices, and a final check
   against the spec.

## Where the AI was wrong

- **Bad input changed things anyway.** Typing 500% vacancy passed through 50%,
  which applied and saved before the error appeared. Found by the UI agent.
- **Typing 7.05 gave 75.** The input rewrote half-typed values. My own test set
  whole values and missed it; the agent typing key by key did not.
- **"Cap rate" divided by price + repairs.** That is yield on cost; standard cap
  rate uses price. On P001: 8.82% vs 10.23%. Both are now shown, correctly named.
- **Flip ignored buy-side closing costs that rental charged.** An inconsistency
  between two functions; it overstated three flips into profit.
- **The verdict could contradict the colour.** "DSCR 1.15, under the 1.15 floor":
  the check used the raw number, the text the rounded one.
- **Two of my own test expectations were wrong**, not the code: a guessed "closest
  miss" and a "money-losing" example that actually made $9,600. Expectations now
  come from an independent script, not memory.

## How I verified the work

- Mortgage payments pinned to published amortization tables, not to the code.
- Every figure on five listings recomputed by a separate script that does not
  import the app; 105 tests, run on every push by GitHub Actions.
- Mutation testing by the reviewer: deliberately broken code must fail a test.
- Real-browser passes at desktop and phone width, with server failures injected.
- Production checked after each deploy, with throwaway ids that were deleted.

## What I did without AI

- Chose Track 1 and the product rules: default to Flip, warn past three picks
  instead of blocking, fold failing listings, rank Pending last, add "Not for me".
- Decided to test the interface in a real browser, not only the logic.
- Set up Vercel and Neon myself, and kept the database password out of the chat.
- Decided what to cut: comparison, map, accounts.

## Full history

- Claude Code, condensed and redacted, from the moment the window opened: [docs/ai-history/claude-code-build-transcript-condensed.md](docs/ai-history/claude-code-build-transcript-condensed.md)
- The separate assistant: [docs/ai-history/separate-ai-assistant-summary.md](docs/ai-history/separate-ai-assistant-summary.md)
