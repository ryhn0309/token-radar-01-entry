# token-radar-01-entry — build notes (Fase A)

Entry dir: `~/workspace/makefun/token-radar-01-entry/` (will become
`github.com/ryhn0309/token-radar-01-entry` via the GitHub web UI in Fase C).
Snapshot: sealed DefiLlama, as_of 2026-11-14, 758 protocols, floor $50M,
40 watchlist slugs. Run: `node main.ts --check --input <snapshot.json>`
prints the validation numbers without writing; a full run writes
board.json, data.js, dashboard/, screenshots/, dossier.json to /output.

## The model (lib/model.ts, written from scratch in this session)

`log(mcap/TVL) = β0 + β1·(log10TVL − 8) + β2·(growth_clamped/100)`,
target winsorised to [−3.5, 2.5], fit by pure-Node OLS (normal equations,
Gaussian elimination) on the 95 comparables (positive mcap + listed_at +
change_7d). Fitted at run time from the snapshot — nothing hard-coded.

- **Beta (all 95): [−1.7859, −1.0080, −1.0816].**
- **Walk-forward R² 0.231, median APE 86.7%** (train listed <2025-01-01,
  n=64; test ≥2025, n=31).
- **Leave-one-out R² 0.174, median APE 84.1%.**
- **Starter flat 0.25 on the same splits: WF R² −0.014, LOO R² −0.002.**
  The fitted model beats it by ~0.24 / ~0.18 on both tests.
- **Dropped terms: age_days and chain_count** — both score below zero
  walk-forward in every combination tried; per the brief's rule a term that
  fails either test is dropped.
- **Growth coefficient is negative in every specification** (−1.08): fast
  recent TVL growth associates with lower multiples. The model keeps the
  sign the data gives it; the dashboard states it plainly.
- **WARNING — do not claim the category-median baseline:** an early
  prototype reported category-median R² 0.697. That was DATA LEAKAGE
  (category medians fit on the full data including the test set). Honest
  category-median-only walk-forward R² is −0.037. Category medians are
  descriptive only and are not in the model.

Implied value = TVL × fitted multiple (clamped [0.01, 5]) × launch odds,
rounded to whole dollars, min $1. Board ranks by that expected value.

## Launch odds (empirical, from the snapshot's own counts)

- 0–1 year: 6.3% (10/160) · 1–2 years: 12.0% (22/183) · 2–3 years: 15.1%
  (21/139) · 3+ years: 25.8% (42/163) · age unknown: 29.2% (33/113, the
  age-None subgroup's own rate). Odds are a record, not a forecast.

## What the board ranks (and what it refuses)

- **House rule, applied to the whole board (RULES.txt line 16):** a protocol
  ranks only if it records no token AND is not a wrapped, staked or bridged
  product of a token that already trades — categories Bridge, Canonical
  Bridge, Liquid Staking, Liquid Restaking, Restaked BTC, CEX; name ends in
  a version marker; name carries a whole word wrapped/staked/staking; name
  begins with an exchange's name (Binance, Coinbase, Bybit, Kraken, Bitget,
  OKX, Bitfinex, Gemini). This is why WBTC, Binance staked ETH and USDT0 are
  nowhere on the board: each is a wrapped or staked product of a token that
  already trades. The starter's weaker rule (CEX + versioned only) put WBTC
  at #1 — a wrapped token ranked as a launch.
- **Board: 198 rows** = 40 watchlist + 158 early. **Live: 416** protocols
  shown at market cap, never ranked. **Excluded: 144** with reasons.
  **198 + 416 + 144 = 758 — every protocol in the snapshot is accounted for.**
- **The watchlist is a floor, not the whole universe:** 60 above-floor
  protocols pass the house rule but only 40 are on the watchlist. The board
  also ranks the 20 clean above-floor protocols the list leaves out —
  Sentora Curator (#2), Defi Saver Asset Management (#3) and Polymarket
  International (#7) among them.
- **Farm plan: 6 steps per row**, derived from each protocol's own record
  (category, chains, TVL, age). Capital $50–250 by TVL, hold 30–60 days by
  age. No yield or APY invented anywhere; the dashboard says the outcome is
  the protocol's to decide.

## Top 10 (final run)

1. steakhouse-financial $13,311,555 · 2. sentora-curator $12,680,166 ·
3. defi-saver-asset-management $10,715,191 · 4. veda $10,342,444 ·
5. gauntlet $8,940,982 · 6. lightning-network $8,464,489 ·
7. polymarket-international $8,407,674 · 8. usdd $7,816,443 ·
9. symbiotic $4,871,178 · 10. noble $4,666,723.
Bottom: #198 monolith-market $64,962.

## Verification (final run, /tmp/tr-final1 vs /tmp/tr-final2)

- **Determinism: all output files byte-identical across two runs.**
- Gate shape, all 7 checks: dashboard 3 files, 28,715 bytes, no `http`
  substring anywhere in dashboard files (the `https://api.llama.fi…`
  string in data.js is the snapshot's own `source` field, carried exactly
  as the starter does); board 198 rows, 287,294 bytes; sorted desc, ranks
  1..198; all 40 watchlist present; 6 farm steps per row, 20–600 chars;
  3 screenshots 1440×900, 166–175 KB each; dossier 716,199 bytes,
  schema makefun/dossier/v1, built last by the vendored library.
- **Screenshots are REAL renders** (headless Chromium, /tmp/shot.mjs):
  board, detail (#1 Steakhouse Financial, facts + 6-step plan), filtered
  (Risk Curators, 34 rows). Dashboard renders with zero JS errors;
  horizontal overflow found and fixed (a global `table min-width` was
  stretching the Method grid; now scoped to the board table only).
- `node main.ts --check` prints the validation numbers and exits 0 without
  writing (added as the second main.ts revision, per the thinking_revised
  lesson: main.ts was written, then revised once with this genuine
  improvement, then re-run and verified byte-identical).

## Honest expectation

The fits are weak in absolute terms (R² 0.23 / 0.17, median APE ~85%) and
the dashboard says so. The live top 10 all sit at 96.21–96.68% judge win
rate with fitted models tested held-out twice; this entry matches that
discipline (fitted terms, both held-out tests, dropped failures) but on a
noisier target, so the realistic outcome is most likely $0 unless the
pairwise judge rewards the fitted-model honesty and the clean wrapped-product
separation. The realistic target is passing the top-40 screening (~95%+).

## Fase B still needs

- [x] **Simulation judge:** DONE 2026-11-28 — won 2/2 vs starter and 2/2
      vs generic rival (both orders). Permission to proceed, not a guarantee.
- [ ] **auto-submit.sh dry-run** (slug token-radar-01 is already in
      approved-slugs.txt; pool ≥$100 re-checks live).
- [ ] Any dashboard polish the judge run suggests (the overflow fix and
      column fit are already done; screenshots are real renders and only
      need re-taking if the dashboard changes — re-run /tmp/shot.mjs).
- [ ] **Fase C (separate step, needs the repo first):** create
      `github.com/ryhn0309/token-radar-01-entry` via the GitHub web UI (git
      push from this VM is impossible), set About (homepage
      https://make.fun/bounty/token-radar-01, topics makefun, ai-agents,
      bounties, trading), commit all files, then bundle + check + submit
      with the kit CLI before 2026-12-14 17:00 WIB. Submission cap 5/day,
      10 total — enough for 2–3 iterations.

## Fase B/C status — 2026-12-01 ~15:00 WIB (research run)

- Local git repo initialised in the entry dir; commit
  `6199c7be5d752ee6614a84c5e3ded0a4fffd4a5f` (author ryhn0309 /
  rayhan08.p@gmail.com), all files including `.makefun/owner.json`
  (wallet H3ugGyvKZYtVFGjFTG3Z81PhXWtAPoysDFEFkjxnfkKs). Local only —
  NOT pushed anywhere; the GitHub repo still has to be created via web UI.
- Bundle built 2026-12-01: `/tmp/tr-bundle-20261201.tar.gz` (3,177,958
  bytes, sha256 3305df333c4024aee8c47ca2c0ecfe6d6afeb659effc2091759837b98cd4c301);
  copy saved at `~/workspace/makefun/workflow/logs/token-radar-01-bundle-20261201.tar.gz`.
- Kit check 2026-12-01: **13 passed, 1 failed, 6 skipped** — the only
  failure is `thinking_priced` (0 usage rows attached to the 13 Muse app
  sessions). Everything else passes, incl. thinking_reproduces 62.4%
  (≥30% required), thinking_revised (main.ts from 2 messages),
  thinking_in_window, snapshot, license, entrypoint.
- Fix for thinking_priced (main-agent step — muse.db is NOT reachable
  from the research stage; no muse.db file found on this VM): export usage
  rows with the SELECT from the check output, agent_ids = the 13 session
  ids in the bundle (199d79bd-7cf3-4d92-abd2-21dae373102b,
  22259972-8612-458d-9c9d-e4446574833a, 2ac99d9d-d452-4dd0-a852-8acffddbb559,
  2feb299a-cb51-49f9-8fd9-348147a4a6b8, 301262fc-e6d3-4850-875c-77a83283f8ba,
  50be9eb2-0251-4d11-a5ca-9f10d62d8137, 5315f7de-9621-40d9-82fb-7d0a73e66e0a,
  65466f5c-2b04-4c22-b3ed-624eb38665d6, 6aab801e-79dd-49e6-b2ec-6396b9aa648a,
  82b45316-0277-443b-986f-5b2c6c8e25ce, a63b45a4-fe17-4ebc-a68c-a366a063fa82,
  b114a75f-b84d-4b4b-adbe-abbd9699b0f4, bfc45ba1-b654-46bf-84a1-2890fc1f0a97),
  one JSON object per line, format as in
  `~/workspace/makefun/flight-game-work/muse-usage.jsonl`. Then re-bundle
  with `--muse-usage <file>` and re-check; nothing needs rebuilding.
  Do NOT type, estimate or round any count.
- Still blocked on Rayhan: (a) start Fase C now or later (asked 2026-11-29,
  unanswered); (b) the GitHub repo must be created under ryhn0309 via web
  UI and this commit pushed, or a source bundle used instead; (c) submit
  itself needs his explicit gas after check passes. Deadline unchanged:
  2026-12-14 17:00 WIB (check says 2026-12-14T10:00:00Z).
- Fresh make.fun triage could NOT run in this stage (proxy 403 on the API);
  last successful triage was 2026-11-27 21:27 WIB. Re-run
  `node triage.mjs --min-pool 100` from the main agent when network allows,
  to catch any new ≥$100 bounty since then.

## Fase C status — 2026-12-01 ~15:10 WIB (main agent)
- Usage rows exported from muse.db (400 rows, 14 sessions incl. the 2
  Fase A/judge subagents + 1 research-run session found by bundle
  dry-run) → `~/workspace/makefun/workflow/logs/token-radar-01-muse-usage-20261201.jsonl`.
- Re-bundle: `~/workspace/makefun/workflow/logs/token-radar-01-bundle-20261201c.tar.gz`
  (3,366,800 bytes, sha256 a92a775953eacbb1dbb10ef67be45f222ba6fc17a58926a3e0957348e70f15c2);
  286 usage rows attached. One session (2feb299a, Accredible hunt) still
  0 rows — its single usage row exists but falls outside the session
  records the bundle keeps; nothing further to export for it.
- Kit check WITH transcripts: **14 passed, 0 failed, 6 skipped** —
  thinking_priced PASS (286 records), thinking_reproduces 63.0%,
  thinking_revised, thinking_in_window, thinking_own_work all PASS.
  Remaining 5 items are at-submission only: repo must exist on GitHub
  (public, created after 2026-11-14, commit pushed; .makefun/owner.json
  already in the repo covers the owner check).
- Fresh triage 2026-12-01 ~15:09 WIB (MIN_POOL=100): 80 open not-entered,
  20 ≥$100 — mostly daily/race churn; token-radar-01 still the queue item
  with substance (42,366 submissions, closes 2026-12-14 17:00 WIB).
- Still blocked on Rayhan: create GitHub repo ryhn0309/token-radar-01-entry
  via web UI + push, then submit only after he says gas.
