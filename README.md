# Dip Keeper — BTC Ledger Bot

[![make.fun](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/permanaraya26-hash/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/rank.svg)](https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/permanaraya26-hash/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/reward.svg)](https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A trading bot for make.fun's **"BTC Ledger: Trade 14 Assets, Keep the Most BTC"**
bounty (`u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4`).

It starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC on
15-minute candles. The score is final BTC × (1 − worst drawdown).

## Strategy

Dip-buy with a confirmed trend, ride the winners, cut the losers:

- **Buy** 30% of total holdings when an asset's close is ≥ 0.80% below its
  24-step high **and** above its 48-step moving average; prefer the asset with
  the deepest dip when several have dipped (laggard rotation).
- **Sell** the whole position at take-profit +8%, hard stop −6%, trailing stop
  −5% from the peak, or on a trend break (below the 96-step MA).
- **Drawdown guard:** stop entering and exit losing positions when total
  holdings fall more than 4% below their peak.
- **Fallback:** if no buy has filled by step 96, buy the first asset trading
  above its trend average, so the entry always clears the one-trade bar.

See [STRATEGY.md](STRATEGY.md) for the full decision rules and [NOTES.md](NOTES.md)
for the leaderboard study and tuning evidence.

## Run

```sh
node main.ts
```

One JSON candle line in on stdin, exactly one JSON decision line out on stdout,
in lockstep; reads until stdin closes, then exits. Node 22, standard library
only, no dependencies, no network, no randomness — two runs on the same candles
give identical decisions.

## Local grade (practice window)

```sh
node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot . --driver process
```

Practice-window dev score: **1.0510** (final 1.0674 BTC, worst drawdown 1.54%,
10 trades). Practice scores do not count toward the final places. On the same
window time-reversed (a synthetic down market) the bot scores 0.9632 with a
1.97% drawdown — the design trades a little upside for real downside protection.

## License

MIT — see [LICENSE](LICENSE).
