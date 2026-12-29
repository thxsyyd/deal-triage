# Plan: front end

Drafted from SPEC.md for Daisy to review before any UI code is written.
Each task is one slice: built, tested and committed on its own. A separate
reviewer agent checks every two slices (Daisy's call, to stay inside the
time budget; per-slice review was costing more than it caught).

## Shape of the app

One page, no router.

```
Header      "30 in · 8 pass as a flip"      [ Flip | Rental ]   Shortlist (2)
Assumptions  collapsed strip: "70% rule · 8% selling · 5 mo hold …  Edit"
Passing      ranked cards
Failing      "22 more don't clear the 70% rule"  ▸ (collapsed)
```

- **Card** (closed): address, city, price, verdict in words, the two numbers
  behind it, estimate labels, Pending tag, ☆ shortlist button.
- **Card** (open, in place): the full math for the current strategy, each line
  with its formula and the assumption it used. Opens in place rather than in a
  side panel so the same layout works on a phone.
- **Assumptions**: editing a field recomputes everything live; invalid input
  shows the reason and is not saved; valid input saves after a short pause.
- **Shortlist**: drawer listing picks with a note box each. A 4th pick is
  allowed with a nudge: "You planned to visit 3."

Verdict copy, so cards say *why* and not just a score. Numbers are from the seed data (P021, P001, P007) except the last row, which is a template:

| Case | Text |
|---|---|
| Flip pass | Asking $36,000 under the 70% ceiling |
| Flip fail | Asking $3,200 over the 70% ceiling |
| Rental pass | Clears $11,723 a year after the mortgage (cash-on-cash and DSCR sit beside it on the card) |
| Rental fail, thin | DSCR 1.02, under the 1.25 lender floor |
| Rental fail, negative | Loses $N a year after the mortgage |

## Data flow

- Listings come from `GET /api/properties` (Postgres), not from the bundled
  JSON, so the UI uses the same source as the API.
- Each browser makes a random UUID once and keeps it in localStorage; it is
  sent as `x-client-id`. This is identity, not storage: the shortlist and
  assumptions themselves live in Postgres.
- All finance math runs in the browser from `src/lib/finance.ts`, so changing
  an assumption updates instantly with no round trip.

## Server work still missing

- `GET / PUT /api/assumptions` for AC6. PUT runs the same
  `validateAssumptions` the UI uses, so the server never stores a value the
  client would reject.

## Tasks

| # | Slice | Done when | Covers |
|---|---|---|---|
| T1 | Ranking module: `rank(list, strategy)`, `verdict`, `failingHeading` | Tests: flip and rental top 3 differ on seed data; ties broken as SPEC says; verdict strings match the table above | AC2, AC3 |
| T2 | Assumptions API | Tests for validation; live PUT then GET round trip | AC5, AC6 |
| T3 | Client id and API hooks | Same id across reloads; requests carry it | AC6, AC7 |
| T4 | List view: header counts, strategy switch, passing cards, collapsed failing section, estimate labels, Pending tag | Opens on Flip; 8 pass; switching to Rental shows 13 | AC1, AC2, AC3, AC8, AC9, AC12 |
| T5 | Card detail | Each metric shows formula and assumption | AC4 |
| T6 | Assumptions panel | Typing 500 for vacancy % is refused; a valid change survives reload | AC5, AC6 |
| T7 | Shortlist drawer with notes and the 4th-pick nudge | Add, note, reload, still there; 4th shows nudge | AC7, AC13 |
| T8 | Phone layout and CI | Full core flow at 375 px; GitHub Actions runs tests and build | AC10, AC11 |
| T10 | "Not for me": dismiss, undo, restore; `api/dismissed.ts`; ranking excludes dismissed (added after Muse's acceptance check) | Dismissed survives refresh; undo restores a shortlist pick with its note | AC14 |
| T9 | Reviewer agent: end to end in a real browser, desktop and 375 px | Report with no blocking findings | all |

Docs (README, decision log, AI log) are written as tasks finish, not at the end.
Final step: a reviewer agent checks the deployed site against every AC in
SPEC.md and reports pass, fail or cut, with reasons.

## Risks

| Risk | Plan |
|---|---|
| UI polish eats the time budget | Plain CSS, no component library; T4 to T7 are function first, then one styling pass |
| Assumptions PUT on every keystroke | Save after 600 ms without typing, and only when valid |
| Reviewer's shortlist mixing with mine | Per-browser id; a private window starts empty |
| Mobile found broken at the end | T8 is checked before docs, not after |

## Decisions Daisy can change

1. Card opens in place, not a side panel.
2. Assumptions sit in a collapsed strip under the header.
3. One assumptions set per browser, shared by both strategies.
