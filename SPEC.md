# Spec: Deal Triage

Written after the data check, before any UI. Daisy owns this page as product
owner; the build is checked against it at the end.

## User

Maya, a real estate investor who does both fix-and-flip and buy-and-hold.
She gets about 40 off-market listings a week and has 10 minutes to pick the
3 worth a site visit.

## Problem

- 40 listings in 10 minutes is 15 seconds each. She cannot run numbers that fast.
- Most listings fail basic math: in the seed data only 8 of 30 clear the 70%
  rule. She wastes time on houses that were never deals.
- A flipper and a landlord want different houses. Flip top 3 and rental top 3
  share one property.
- A single score with no explanation is not trusted.
- ARV, repair cost and rent are estimates. If the product hides that, it lies.

## Core flow (must work end to end, deployed)

1. Open the site. Listings are already analysed for the current strategy.
   The header says how many came in and how many pass.
2. Switch between Flip and Rental. Which listings pass, and their order, change.
3. Open one listing. Within a minute she sees the verdict, the two numbers
   behind it, and the math with every assumption.
4. Change an assumption. Every number updates. The change is saved.
5. Add listings to a shortlist with a note. It survives refresh and redeploy.

## Acceptance criteria

| # | Criterion | How it is checked |
|---|---|---|
| AC1 | Deployed URL opens with no login | Open in a private window |
| AC2 | Strategy switch changes pass/fail and order | Flip vs rental top 3 differ on seed data |
| AC3 | Every listing states pass or fail and why, in words | Read 5 cards |
| AC4 | Detail shows at least two return metrics per strategy, with formulas and assumptions visible | Flip: margin under the 70% ceiling, profit, ROI. Rental: cash-on-cash, cap rate, DSCR |
| AC5 | Assumptions are editable in the units shown (percent, months, years); out-of-range input is refused with a message | Type 500 for vacancy %; type 90 for the 70% rule |
| AC6 | Assumptions are saved server-side per browser | Change one, refresh, reopen |
| AC7 | Shortlist add, remove, note; persisted in Postgres | Refresh; redeploy; still there |
| AC8 | ARV, repair and rent are labelled as estimates | Visible on card and detail |
| AC9 | Pending listings are marked as likely unavailable | P022 shows a tag |
| AC10 | Usable on a 375 px wide phone | Real phone or emulator, full core flow |
| AC11 | Finance logic has tests that run in CI | GitHub Actions green |
| AC12 | First visit opens on Flip, later visits on the last strategy used; failing listings sit collapsed below the passing ones, with how far each missed | Private window, then switch and refresh |
| AC13 | A 4th shortlist pick is allowed and shows a nudge | Add four |
| AC14 | "Not for me" takes a listing out of the ranking, can be undone or restored, and is stored like the shortlist | Dismiss one, refresh, restore it |

## Ranking

- Flip: passes if asking price is at or under the 70% ceiling **and** profit
  after costs is positive. Ranked by margin under that ceiling, profit as
  tie-breaker.
- Rental: passes if cash flow is positive and DSCR, as shown to two decimals,
  is at least the floor (1.25). Ranked by cash-on-cash, DSCR as tie-breaker.
- Pending listings that pass go after every available one (Daisy, 2026-12-28).
- Failing listings are ordered closest miss first: flip by the worse of its two
  shortfalls (dollars over the ceiling, or dollars lost after costs), rental by
  highest DSCR.
- Money is compared in cents and DSCR at two decimals, so the verdict text and
  the pass/fail colour always agree.

## Not doing (and why)

- **Map.** Location is not the decision here; the math is. A map would also
  make this look like my earlier Seattle project, which answers a different question.
- **Login or accounts.** The challenge forbids a login wall; a random browser id
  is enough to keep reviewers' shortlists apart.
- **Photos, comps, ARV estimation.** No data for them; inventing it would be worse than leaving it out.
- **Financing for flips.** Hard-money terms vary too much to default. ROI is all-cash.
- **Real listing APIs.** Synthetic data only, per the challenge rules.
- **Sharing a shortlist between users.** One investor, one list.

## Product decisions (Daisy, 2026-12-28)

1. **Default strategy is Flip.** Flippers are New Western's core buyers, and
   opening on "8 of 30 pass" shows the triage in the first second. After the
   first visit, the browser remembers the last strategy chosen (Daisy, after
   testing: a refresh that jumped back to Flip felt like losing her place).
2. **Shortlist warns past 3, does not block.** The goal is three; the investor
   still decides. A fourth pick shows a nudge, not an error.
3. **Failing listings collapse at the bottom.** One line says how many failed;
   expanding it shows how far each one missed. Nothing is hidden, so a
   near-miss (P007: $1,300 over the ceiling, $75k projected profit) can still
   be found.
4. **Pending listings rank after available ones.** Maya has three visits; a
   house that is probably under contract should not take one of them.
5. **"Not for me" (added late).** A listing can pass on the numbers and still be
   wrong for her. Dismissing removes it from the ranking and the shortlist, can
   be undone, and persists.
