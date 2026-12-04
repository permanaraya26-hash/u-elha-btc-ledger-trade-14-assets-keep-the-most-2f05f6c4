# STRATEGY.md — Dip Keeper

A bot for make.fun's "BTC Ledger: Trade 14 Assets, Keep the Most BTC"
(`u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4`).

It starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC on
15-minute candles. The score is final BTC x (1 - worst drawdown), so the bot is
built to do two things at once: catch the market's up-moves and never give much
back. Every parameter below was tuned on the practice window (1-4 Dec 2026) and
checked on the same window time-reversed as a down-market stress test; the
evidence is in NOTES.md.

## How it decides

The bot keeps, per asset, the history of closes, whether it holds a position,
the entry fill price, the position's peak close, and the order it decided on the
last line. It also keeps its own exact ledger (BTC balance and position sizes in
integers, using the rules' own fill and fee formulas) so it always knows its
total holdings E and its drawdown from its equity peak.

**Entry — dip-buy with a confirmed trend.** When it holds no position in an
asset, it buys 30% of total holdings if all of these hold:

1. The asset's close is at least 0.80% below its highest close of the last
   24 steps (6 hours) — it is buying a dip, not chasing a top.
2. The close is above its 48-step (12-hour) moving average — the dip is inside
   an uptrend, not the start of a slide. This filter is what keeps it out of
   real downtrends.
3. No other asset's dip below its own 24-step high is more than 20 bp deeper —
   a laggard / rotation preference: when several assets have dipped, it waits
   for the deepest one instead of buying the first line that arrives.
4. It is past step 48 (so the trend average exists), not in the last 12 steps
   of the 288-step window, not in a 4-step cooldown after an exit on that
   asset, and total holdings are not more than 4% below their peak (drawdown
   guard).

**Exits — let winners run, cut losers.** While holding an asset it sells the
whole position (100%) when any of these fires:

- Take-profit: close is +8% above the entry fill price.
- Hard stop: close is -6% below the entry fill price.
- Trailing stop: close is -5% below the position's highest close since entry.
- Trend break: close is below its 96-step (24-hour) moving average while also
  below its close 12 steps ago.
- Drawdown guard: total holdings are more than 4% below their peak and this
  position is below its entry price.

There is no tight take-profit: on the practice window the whole move arrived in
the second half, and selling at +3% left most of it on the table.

**Zero-trade insurance.** An entry with no filled trade ranks below every entry
that traded and takes no prize. If no buy has filled by step 96 (24 hours) and
an asset's close is above its 48-step moving average, the bot buys 30% of that
asset. This only fires in a market that rises smoothly without ever dipping
0.80% — otherwise the dip rule has already traded.

**Sizing.** Buys are always 30% of total holdings; sells always close the whole
position. A buy is only sent when its spend fits the BTC balance after the buys
still waiting to fill, so the replay never has to reject it for insufficient
funds. 30% was the best of 20/25/30/40/50% on the practice window.

## What it does not do

- No leverage, no shorting, no real money, no on-chain transaction, no network.
- No randomness and no clock: every decision is a pure function of the candles
  seen so far, so two runs on the same candles give identical decisions.
- No volume (the feed's volume is always "0") and no high/low are used for
  decisions except through the close history; fills and marks use open/close
  only, as the rules do.

## Robustness to missing candles

An order decided on an asset's line fills at the open of that asset's next
candle. The bot only treats an order as filled when the asset's next line
arrives exactly one step (15 minutes) later; a later line means the asset had
no candle at the next step, so the order was rejected and the bot's state is
left unchanged. An unparsable input line is answered with a hold, so the bot
stays in lockstep whatever arrives. All prices and money are BigInt integers
(pBTC and 10^-12 units), so there is no floating-point drift.
