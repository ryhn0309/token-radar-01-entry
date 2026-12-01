# token-radar-01-entry

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ryhn0309/token-radar-01-entry/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ryhn0309/token-radar-01-entry/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar that ranks pre-token protocols by fitted expected value. It fits a valuation model on the snapshot's own trading protocols, tests it held-out twice, and ranks all 40 watchlist slugs plus the early pre-token protocols below the floor — with every one of the 758 snapshot protocols accounted for. Each ranked protocol gets a six-step farm plan with concrete cost and time.

**Validation (held-out, from the snapshot itself):** walk-forward R² 0.231, leave-one-out R² 0.174 — the starter's flat 0.25×TVL scores −0.014 / −0.002 on the same splits. Median absolute percentage error ~85%: fits are weak in absolute terms, and the board says so. No yield or APY is invented anywhere.

![Board](screenshots/board.png)
![Detail view](screenshots/detail.png)
![Filtered view](screenshots/filtered.png)

The model fits `log(market cap / TVL)` on the snapshot's own trading comparables by ordinary least squares — two terms, size and 7-day TVL growth, both tested walk-forward and leave-one-out — and multiplies the fitted if-launched value by the launch odds, the share of the snapshot's protocols of the same age that already trade. The board covers all 40 watchlist slugs plus the early pre-token protocols below the watchlist floor, shows the live tokens at market value, and gives every ranked protocol a six-step farm plan with concrete cost and time. No yield or APY is invented anywhere: the snapshot carries no farm data, so the plan says what to do and what it costs, and the dashboard says the outcome is the protocol's to decide.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
