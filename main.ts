// Dip Keeper — a BTC Ledger bot (agent-fun/btc-ledger/v1).
//
// Buys dips with a confirmed trend, rides winners, cuts losers, guards the
// drawdown. Written from scratch for the make.fun competition
// "BTC Ledger: Trade 14 Assets, Keep the Most BTC".
//
// Strategy in short (full version in STRATEGY.md):
//   - Entry: close >= 0.80% below the 24-step (6h) high AND close above the
//     48-step (12h) moving average; 30% of total holdings per buy.
//   - Laggard preference: defer a buy when another asset's dip is > 20 bp deeper.
//   - Exit: take-profit +8% from entry fill, hard stop -6%, trailing stop -5%
//     from the position's peak close, trend-break exit (below 96-step MA while
//     also below the close 12 steps ago).
//   - Drawdown guard: if total holdings fall > 4% below their peak, stop entering
//     and exit any position below its entry.
//   - Fallback: if no buy has filled by step 96, buy 30% of the first asset
//     trading above its 48-step MA (an entry needs >= 1 filled trade).
//   - 4-step cooldown after an exit on the same asset; no entries in the last
//     12 steps of the 288-step window.
//
// Protocol: one JSON candle line in on stdin, exactly one JSON decision line out
// on stdout, in lockstep; read until stdin closes, then exit. No network, no
// randomness, no clock: every decision is a pure function of the candles seen so
// far, so two runs on the same candles give identical decisions. All prices and
// money are BigInt (pBTC, 10^-12 BTC; quantities in 10^-12 units), using the
// ledger's own formulas, so the bot's internal equity matches the replay's.
//
// One file, no imports, erasable TypeScript (Node 22 runs it as it is).
// The grader runs `node /bot/main.ts` with this directory mounted at /bot.

const STEP_MS = 15 * 60_000;
const TOTAL_STEPS = 288; // the rules fix the window at 288 fifteen-minute steps.

// --- Tuned parameters (see NOTES.md for the tuning evidence) ---
const DIP_WIN = 24; // steps for the dip high-water mark (6h)
const DIP_BP = 80; // entry: close at least 0.80% below the 24-step high
const TREND_WIN = 48; // steps for the trend moving average (12h)
const TREND_BREAK_WIN = 96; // steps for the trend-break moving average (24h)
const LAGGARD_TOL_BP = 20; // defer when another asset dipped > 20 bp deeper
const TP_BP = 800; // take-profit: +8% from entry fill
const SL_BP = 600; // hard stop: -6% from entry fill
const TRAIL_BP = 500; // trailing stop: -5% from the position's peak close
const SIZE_PCT = 30; // buy size, percent of total holdings
const COOL_STEPS = 4; // cooldown after an exit on the same asset
const NO_ENTRY_LAST = 12; // stop opening in the last 12 steps
const DD_GUARD_BP = 400; // equity drawdown guard: 4% below peak
const WARMUP_STEPS = 48; // no entries before the trend MA exists
const FALLBACK_STEP = 96; // zero-trade insurance: first fill must come by here
const FEE_NUM = 9970n; // 0.3% fee: keep 9970/10000
const FEE_DEN = 10000n;
const SCALE = 1000000000000n; // 1 BTC in pBTC; also 1 whole unit in 10^-12 units

const HOLD = '{"action":"hold"}\n';

/** Per-asset state: price history, position, and the order decided last line. */
interface AssetState {
  closes: bigint[]; // closes seen, in step order
  held: boolean; // a filled buy is open (per the bot's own ledger tracking)
  qty: bigint; // position size, 10^-12 units (0 when not held)
  entry: bigint; // fill price of the open position (pBTC per whole unit)
  peak: bigint; // highest close since entry
  pending: { side: 'buy' | 'sell'; t: number; spend: bigint } | null;
  coolUntil: number; // step index; no re-entry on/before this step
}

const assets = new Map<string, AssetState>();

function assetState(asset: string): AssetState {
  let s = assets.get(asset);
  if (s === undefined) {
    s = { closes: [], held: false, qty: 0n, entry: 0n, peak: 0n, pending: null, coolUntil: -1 };
    assets.set(asset, s);
  }
  return s;
}

// --- The bot's own ledger (mirrors RULES.txt exactly) ---
let balance = 1000000000000n; // pBTC; starts at 1 BTC
const latestClose = new Map<string, bigint>();
let peakEquity = 1000000000000n;
let anyFill = false;
let step = -1; // index of the current step (distinct t values, in arrival order)
let lastT = -1;

/** Total holdings E = BTC balance + every position at its latest close. */
function totalHoldings(): bigint {
  let e = balance;
  for (const [a, st] of assets) {
    if (st.qty > 0n) {
      const p = latestClose.get(a);
      if (p !== undefined) e += (st.qty * p) / SCALE;
    }
  }
  return e;
}

/** Spend of buy orders still waiting to fill (they still count against the balance). */
function pendingBuySpend(): bigint {
  let s = 0n;
  for (const st of assets.values()) if (st.pending !== null && st.pending.side === 'buy') s += st.pending.spend;
  return s;
}

/** Moving average of the last n closes, or null while fewer than n exist. */
function movingAverage(closes: bigint[], n: number): bigint | null {
  if (closes.length < n) return null;
  let sum = 0n;
  for (let i = closes.length - n; i < closes.length; i++) sum += closes[i];
  return sum / BigInt(n);
}

/** How far (in bp) the latest close sits below the high of the last n closes. -1: not enough history. */
function dipBp(closes: bigint[], n: number): number {
  if (closes.length < n) return -1;
  let hi = 0n;
  for (let i = closes.length - n; i < closes.length; i++) if (closes[i] > hi) hi = closes[i];
  const last = closes[closes.length - 1];
  return Number(((hi - last) * 10000n) / hi);
}

/**
 * The decision for one candle line. `line` is the parsed candle; prices are
 * BigInt pBTC per whole unit. Returns the exact JSON line to write.
 */
function decide(c: { asset: string; t: number; open: bigint; close: bigint }): string {
  const st = assetState(c.asset);

  // The order decided on this asset's previous line filled at this candle's
  // open only when this is the very next step. A later line means the asset
  // had no candle at the next step, so the order was rejected: nothing changed.
  if (st.pending !== null) {
    if (c.t === st.pending.t + STEP_MS) {
      if (st.pending.side === 'buy') {
        const qty = ((st.pending.spend * FEE_NUM) / FEE_DEN * SCALE) / c.open;
        if (qty > 0n) {
          balance -= st.pending.spend;
          st.qty += qty;
          st.held = true;
          st.entry = c.open;
          st.peak = c.open;
          anyFill = true;
        }
        // qty 0: the fill is rejected and takes no BTC; stay unheld.
      } else {
        // Sell 100% always closes the whole position (rules: a sell asking for
        // as much as the position holds sells the whole position).
        if (st.qty > 0n) {
          balance += ((st.qty * c.open) / SCALE * FEE_NUM) / FEE_DEN;
        }
        st.qty = 0n;
        st.held = false;
        st.coolUntil = step + COOL_STEPS;
      }
    }
    st.pending = null;
  }

  st.closes.push(c.close);
  latestClose.set(c.asset, c.close);
  const e = totalHoldings();
  if (e > peakEquity) peakEquity = e;
  const drawdownBp = Number(((peakEquity - e) * 10000n) / peakEquity);
  const guardOn = drawdownBp > DD_GUARD_BP;
  const close = c.close;

  if (st.held) {
    if (close > st.peak) st.peak = close;
    const fromEntryBp = Number(((close - st.entry) * 10000n) / st.entry);
    const fromPeakBp = Number(((st.peak - close) * 10000n) / st.peak);
    const ma96 = movingAverage(st.closes, TREND_BREAK_WIN);
    const trendBroken =
      ma96 !== null &&
      close < ma96 &&
      st.closes.length >= 13 &&
      close < st.closes[st.closes.length - 13];
    if (
      fromEntryBp >= TP_BP ||
      fromEntryBp <= -SL_BP ||
      fromPeakBp >= TRAIL_BP ||
      trendBroken ||
      (guardOn && fromEntryBp < 0)
    ) {
      st.pending = { side: 'sell', t: c.t, spend: 0n };
      return '{"action":"sell","pct":100}\n';
    }
    return HOLD;
  }

  // Not holding this asset: consider an entry.
  if (step >= TOTAL_STEPS - NO_ENTRY_LAST) return HOLD;
  if (step <= st.coolUntil) return HOLD;
  if (guardOn) return HOLD;
  if (step < WARMUP_STEPS) return HOLD;

  // Zero-trade insurance: if no buy has filled by FALLBACK_STEP, take the
  // first asset trading above its trend average. An entry with no filled trade
  // ranks below every entry that traded and takes no prize.
  if (!anyFill && step >= FALLBACK_STEP) {
    const ma48 = movingAverage(st.closes, TREND_WIN);
    if (ma48 !== null && close > ma48) return buy(st, c, e);
    return HOLD;
  }

  // Dip-buy with confirmed trend.
  const dip = dipBp(st.closes, DIP_WIN);
  if (dip < DIP_BP) return HOLD;
  const ma48 = movingAverage(st.closes, TREND_WIN);
  if (ma48 === null || close < ma48) return HOLD;

  // Laggard / rotation preference: defer when another asset's dip below its own
  // 24-step high is clearly deeper (more than LAGGARD_TOL_BP deeper). The other
  // assets' closes are at most one step stale at decision time, which is fine
  // for a preference, not a rule.
  for (const [other, ost] of assets) {
    if (other === c.asset || ost.closes.length === 0) continue;
    if (dipBp(ost.closes, DIP_WIN) > dip + LAGGARD_TOL_BP) return HOLD;
  }

  return buy(st, c, e);
}

/** Issue a buy of SIZE_PCT of total holdings, if the replay can accept it. */
function buy(st: AssetState, c: { t: number }, e: bigint): string {
  const spend = (e * BigInt(SIZE_PCT)) / 100n;
  // The replay rejects a buy whose spend exceeds the BTC balance less the
  // spend of other buys still waiting to fill; never send one it must refuse.
  if (spend <= 0n || spend > balance - pendingBuySpend()) return HOLD;
  st.pending = { side: 'buy', t: c.t, spend };
  return `{"action":"buy","pct":${SIZE_PCT}}\n`;
}

/**
 * Every line of stdin, split on "\n" alone and decoded as UTF-8: a "\r" stays
 * inside its line (the replay never sends one), an empty line is a line, and a
 * last line with no newline is yielded too. Each is answered before the next
 * is read on.
 */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

/** Parse one candle line; returns null for anything unparsable (answered hold). */
function parseCandle(line: string): { asset: string; t: number; open: bigint; close: bigint } | null {
  let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
  try {
    c = JSON.parse(line);
  } catch {
    return null;
  }
  if (c === null || typeof c !== 'object') return null;
  const { asset, t, open, close } = c;
  if (
    typeof asset !== 'string' ||
    !Number.isSafeInteger(t) ||
    typeof open !== 'string' ||
    typeof close !== 'string' ||
    !/^[0-9]{1,20}$/.test(open) ||
    !/^[0-9]{1,20}$/.test(close)
  ) {
    return null;
  }
  return { asset, t: t as number, open: BigInt(open), close: BigInt(close) };
}

for await (const line of stdinLines()) {
  const c = parseCandle(line);
  let answer: string;
  if (c === null) {
    answer = HOLD;
  } else {
    if (c.t !== lastT) {
      step++;
      lastT = c.t;
    }
    answer = decide(c);
  }
  // Wait for the pipe to take the answer before reading on: one line out per
  // line in, in lockstep.
  if (!process.stdout.write(answer)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
