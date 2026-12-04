# NOTES — BTC Ledger: Trade 14 Assets, Keep the Most BTC

Competition: `u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4`
Prize: $50 (1st $30 / 2nd $14 / 3rd $6). Deadline: 2026-12-11T12:00:00Z (19:00 WIB 11 Dec).
Practice window: 2026-12-01T00:15Z–2026-12-04T00:00Z, 288 steps of 15 min.
Score: final BTC x (1 - worst drawdown), exact-integer math, floored once.
Assets actually traded: ETH, SOL, RAY quoted in BTC (cbBTC). Start 1 BTC paper, 0.3% fee
per trade, every trade 20-100% of total holdings, fills at next candle's open.

## 1. Leaderboard study (mandatory, done before building)

### This competition's dev board (1,037 entries, scores withheld)
Top titles, in board order:
- "Luminous Resonator"
- "Selective Dip-Buy Ledger Bot"
- "BTC Ledger Laggard Rotation"
- "Dip Keeper: Mean-Dip Buyer with Trailing Exit"
- "BTC Ledger Dip-Buy Bot"
- "BTC Ledger: Dip-Buy Trend Bot"
- "Breakout Rider v2 — dip-buy + confirmed-trend follower"
- "BTC Ledger — Dip-buy bot, 5% trailing stop"
- "Ledger Calm v2 — dip-buy with tight drawdown"

### Past btc-race-24h series winners (4,047 entries)
- "CBBTC trend rider"
- "Peak Rider v2 - Buy, Trail, Bank +4%"
- "Breakout-Hold cbBTC Momentum Bot"
- "Dip-Buy Take-Profit"
- "Early-Rise Staged Dip-Buy — +$40.63 dev PnL, 3 trades, TP +4% / SL -2%"
- "BTC race bot v3 — dip-buy-and-ride, trailing stop"

### Winning pattern (distilled, not copied)
Dip-buy entries + confirmed-trend following + trailing stop / take-profit exits,
tight drawdown control, laggard rotation across assets, FEW well-chosen trades
(the +$40.63 winner made only 3 trades). No winner is copied: no winner's repo or
code was read or reused; our bot is written from scratch from the kit's RULES.txt
and the baselines' protocol notes only.

## 2. What the practice data actually looks like

BTC-quoted closes, 288 steps, 1-4 Dec 2026 (computed from the kit dataset):
- ETH: +9.51% total, worst own-drawdown 1.81%, 15-min return sd 30.7 bp
- SOL: +7.08% total, worst own-drawdown 3.60%, sd 36.6 bp
- RAY: +9.86% total, worst own-drawdown 4.73%, sd 45.6 bp
- The whole move came in the SECOND half (first half ~flat: ETH +0.06%, SOL -0.88%,
  RAY +0.39%; second half: +9.44% / +8.04% / +9.43%). The first 48 steps were
  flat-to-down (ETH -0.02%, SOL -1.15%, RAY -1.29%).

Consequences:
- The kit's momentum baseline is terrible here: 440 trades, final 0.788 BTC,
  score 0.621 — churn at 0.3% fee per trade destroys it. Few trades is essential.
- Plain buy-and-hold of a 33/33/33 split from step 2 scores 1.0578 on practice
  (final 1.0844, DD 2.45%) — but on a time-REVERSED window (a -9% down market)
  it scores 0.8291 (final 0.9209, DD 9.97%). No protection = no robustness.
- Tight take-profits (TP +3%) leave money on the table in a trending window;
  tight trailing stops (2-3%) whipsaw out during pullbacks and miss the continuation.

## 3. Design decisions (our bot: "Dip Keeper" style, built from scratch)

- **Entry — dip-buy with confirmed trend.** Buy 30% of total holdings when an asset's
  close is >= 0.80% below its 24-step (6h) high AND the close is above its 48-step
  (12h) moving average. The MA filter is what keeps it out of real downtrends:
  without it, the same dip rule makes 43 trades and scores 0.9851 on practice.
- **Laggard / rotation preference.** A buy is deferred when another asset's dip below
  its own 24-step high is more than 20 bp deeper than this asset's dip (using each
  asset's latest close; the other assets' closes are at most one step stale at
  decision time). The strict version (defer on ANY deeper dip) cost practice score
  (1.0353 vs 1.0510), so the tolerance is 20 bp; at that tolerance it is neutral on
  both test windows while still implementing rotation toward the deepest dip.
- **Exits — let winners run, cut losers.** Take-profit +8% from entry fill, hard stop
  -6% from entry, trailing stop -5% from the position's peak close, trend-break exit
  (close below the 96-step / 24h MA while also below its close 12 steps ago).
  No tight TP: TP +8% beat TP +3% (1.0510 vs ~0.99) and beat no-TP (1.0452).
- **Drawdown guard.** Track total holdings E exactly (BigInt ledger bookkeeping,
  mirroring the rules' fill math). If E falls more than 4% below its peak: no new
  entries, and exit any position currently below its entry. This caps the worst
  drawdown, which the score multiplies by.
- **Fallback entry (zero-trade insurance).** An entry needs >= 1 filled trade or it
  ranks below every trader and takes no prize. If no buy has filled by step 96
  (24h) and an asset's close is above its 48-step MA, buy 30% of that asset.
  In a smooth up-trend with no 0.8% dips this guarantees at least one trade.
- **Sizing.** 30% of total holdings per buy; sells are always 100% (full exit).
  30% beat 20% / 25% / 40% / 50% on practice; 40-50% over-concentrates.
- **Cooldown & end-game.** 4-step cooldown after an exit on the same asset
  (avoids immediate re-buy into the same dip). No new entries in the last 12 steps
  (288-step window is fixed by the rules; an order on the last step never fills).
- **Determinism & robustness.** No randomness, no clock, no network; all prices and
  money as BigInt (exact integer math, same formulas as the ledger). Missing candles:
  a pending order only fills when the asset's next line arrives exactly one step
  (15 min) later; otherwise it is treated as rejected and state is unchanged.
  Every input line is answered exactly once, even an unparsable one (hold).

## 4. Local tuning results (practice window ONLY — dev scores, not final)

Exact-ledger simulator (BigInt, same fill/fee/score math as RULES.txt) in /tmp/btcana
(sim.js / tune*.js — tuning scratch, not shipped). Two test windows: the practice
window forward, and the same window time-reversed (a synthetic -9% down market)
as a robustness stress test.

| strategy | practice score | final BTC | DD | trades | reversed score | reversed final | reversed DD |
|---|---|---|---|---|---|---|---|
| hold (never trades) | 1.0000 | 1.0000 | 0% | 0 | 1.0000 | 1.0000 | 0% |
| momentum baseline | 0.6209 | 0.7880 | 21.20% | 440 | — | — | — |
| buy-and-hold split 33/33/33 | 1.0578 | 1.0844 | 2.45% | 3 | 0.8291 | 0.9209 | 9.97% |
| dip-buy TP+3% / SL-2% / trail-2% | 0.9847 | 1.0011 | 1.64% | 18 | — | — | — |
| dip-buy, no TP, trail-3% | 1.0352 | 1.0540 | 1.78% | 13 | — | — | — |
| **FINAL: dip 0.8% + MA48 + TP+8% / SL-6% / trail-5%, 30%, fallback@96** | **1.0510** | **1.0674** | **1.54%** | **10** | **0.9632** | **0.9825** | **1.97%** |

Chosen design trades ~0.7% of practice score vs naive buy-and-hold for +13.4% on the
down-market stress test. The final window (11-14 Dec) is unknown; robustness wins.

Parameters were kept round (0.8% dip, +8% TP, -6% SL, -5% trail, 30% size) and
checked on both windows to avoid overfitting to one 288-step sample. The kit's
official `grade-local` result is recorded in CHECKPOINT.md.
