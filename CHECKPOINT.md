# CHECKPOINT — slice 1 (build + local grade)

Competition: `u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4`
("BTC Ledger: Trade 14 Assets, Keep the Most BTC", $50, deadline 2026-12-11T12:00:00Z)
Slice: 1 of max 90 minutes. Status: DONE — built, graded locally, deterministic.

## Official dev grade (kit grader, PRACTICE ONLY — does not count toward final places)

Command (docker is NOT installed on this VM, so the CLI's `--driver process`
alternative was used, as its help documents):
`node cli/makefun.mjs grade-local --kit . --bot <entry> --driver process --worktree`

- **Score: 1,050,975,107,733 pBTC (1.0510 BTC)**
- Final BTC: 1,067,377,642,829 pBTC (1.0674 BTC)
- Worst drawdown: 15,367 millionths (1.5367%)
- Trades: 10 (ETH 2, SOL 1, RAY 7), 0 of 864 decisions rejected, fees 11,078,874,175 pBTC
- Bar: met (≥1 filled trade). L1 regrade reproduced byte for byte.
- action_log_sha256: 3cd374cd975b858fb248fa6a43f555aa4904c84fa58c1feda8efd14e427b25dc
- result_sha256: a8a17bfe932a777c74aef1301d34e19a4625116cb8e6adf99a04f9eb516ed7ea
  (cannot equal the server's: this VM runs Node v24.22.1, the server grades on
  pinned Node 22.23.4; that moves result_sha256 only, not the score.)
- Note: "authored 0.000000000 of 418 counted lines" / "no_transcripts" — expected;
  transcripts are bundled by the parent at submit time, not in this slice.

Cross-check: the bot's decisions fed through an independent exact-ledger
simulator give the identical score (1.0510 / final 1.0674 / DD 1.54% / 10 trades).
Two direct runs on the practice input are byte-identical (deterministic).

## Files created in entry/ (all new)

- `main.ts` — the bot. Node 22 TypeScript, stdlib only, no deps, no network,
  no randomness. Dip-buy (≥0.80% below 24-step high) + confirmed trend (above
  48-step MA), laggard preference (defer if another asset dipped >20 bp deeper),
  exits TP +8% / SL −6% / trailing −5% / trend-break (below 96-step MA), 4% equity
  drawdown guard, 30% buys, 100% sells, 4-step cooldown, no entries in last
  12 steps, fallback buy by step 96 if no fill yet (zero-trade insurance).
  One bug found and fixed during testing: `pendingBuySpend` iterated a Map
  directly instead of `.values()` (crashed on first buy attempt).
- `NOTES.md` — leaderboard study + design decisions + tuning evidence.
- `STRATEGY.md` — how the bot decides (required at entry root).
- `README.md` — draft readme with run/grade instructions and dev score.
- `LICENSE` — MIT, with SPDX-License-Identifier: MIT line.
- `.makefun/owner.json` — {"wallet": "BAvym7Fsk8ng4TwKGyj5ZWKog1jkKu3yBTi2F1KPnWAS"}.

## Remaining failures / next tuning ideas

- None blocking. The bot is submittable as-is (parent: repo, bundle, check, submit).
- Optional tuning (do NOT overfit the single 288-step practice window): TP +10%
  scored 1.0498 vs TP +8% 1.0510; trailing 3% scored 1.0490; size 40% scored
  1.0441. Current parameters are the robust pick across both the practice window
  and the time-reversed down-market stress test (0.9632 there vs 0.8291 for naive
  buy-and-hold).
- The 488-byte stderr on local runs is only Node's MODULE_TYPELESS_PACKAGE_JSON
  warning for the .ts file (also true of the kit baselines); well under the 1 MiB
  stderr limit and not on stdout, so the protocol is unaffected.
- Not done in this slice (parent handles): GitHub repo creation, push, transcript
  bundle, `makefun check`, submit.
