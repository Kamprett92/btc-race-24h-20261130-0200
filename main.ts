// Rally-rider: a slow momentum bot for cbBTC on 1-minute bars, long only.
//
// Idea: on 1-minute bars Bitcoin is mostly noise — the dev window's 1-minute returns have a
// lag-1 autocorrelation near zero and 24.6% of its bars are flat — but its multi-hour swings are
// real (the dev window fell 1.5% to $58,282, then rallied 2.8% to $60,859, then gave it back).
// So the bot does nothing most of the time and only buys a move that is already large on a slow
// clock, then rides it behind a trailing stop. Every parameter was chosen on the dev window and
// checked on rolling 12-hour sub-windows of it (mean +$10.31, median +$12.70, worst -$2.80,
// 71% of windows in profit), not on a single wiggle: neighbouring settings (lookback 75-105
// minutes, threshold 0.5-0.7%, trailing stop 1-1.5%) all land within a few dollars of each other
// because they all catch the same kind of move — a strong multi-hour rally — and sit out the chop.
//
//   - Entry, flat: the close is more than 0.5% above the close 90 bars ago (90-minute momentum).
//     Buys with all the cash, one order, full size: at the pool's depth a $1,000 buy pays about
//     15 bps of price impact, so splitting it would not help, and the round trip still costs
//     roughly 40 bps all-in, which is why the trigger is set far above it.
//   - Exit, holding: the whole position, when its value falls 1% below its peak since entry
//     (a trailing stop that also acts as the stop-loss: the peak starts at the entry, so a
//     straight fall out of the gate exits at -1%), or when the 90-minute momentum turns below
//     -0.5%. After an exit the bot waits 30 bars before it may buy again, so it does not chase
//     the same fading move straight back in.
//   - No take-profit: the trailing stop lets a real rally run; the dev window's winning trade
//     banked +2.1% net this way, and a capped exit would have left most of it on the table.
//   - Mean reversion was tried and rejected: buying dips against a 60-240 minute average lost
//     $57-67 on the dev window — this market trends intraday and punishes catching knives.
//   - While warming up (hello.warmup_bars) it sends no order, and it needs 90 closes before it
//     can enter. A signal is level-based, not edge-based, so an order the market refuses
//     (slippage, no bar) is simply decided again on the next bar while the signal holds.
//
// Deterministic: the only inputs are the bars the harness sends and the account it reports; no
// clock, no environment, no randomness, no network, no files. The same bars give the same orders,
// run after run.

import { BPS, runBars, type BarsState, type Batch, type BuyInput, type OrderInput, type SellInput } from './vendor/makefun-bars.ts';

/** Minutes of momentum the entry and the reversal exit read. */
const LOOKBACK_BARS = 90;
/** Enter when the close is this far above the close LOOKBACK_BARS ago (0.5%). */
const ENTRY_THRESHOLD = 0.005;
/** Exit when the 90-minute momentum falls below the negative of this. */
const EXIT_THRESHOLD = -0.005;
/** Trailing stop: sell when the position is worth this fraction less than its peak since entry. */
const TRAILING_STOP = 0.01;
/** Bars to wait after an exit before buying again. */
const COOLDOWN_BARS = 30;
/** Slippage cap on every order, 1% past the close it was decided on. */
const MAX_SLIPPAGE_BPS = 100;

/** The closes seen so far, oldest first, as plain numbers (ratios only, so the scale cancels). */
const closes: number[] = [];
/** Highest position value (quote units) since the current entry; 0 while flat. */
let peakValue = 0n;
/** First batch seq on which a buy is allowed again after an exit. */
let cooldownUntil = -1;

await runBars({
  onBatch(state: BarsState, batch: Batch) {
    // The universe is one symbol; take it from hello so nothing is hard-coded.
    const symbol = state.hello.symbols[0]?.symbol;
    if (symbol === undefined) return [];
    for (const bar of batch.bars) {
      if (bar.symbol === symbol) closes.push(Number(bar.c));
    }
    if (state.warmingUp) return [];

    const held = state.positions.get(symbol);
    const k = closes.length - 1;
    if (k < LOOKBACK_BARS) return [];
    const momentum = closes[k] / closes[k - LOOKBACK_BARS] - 1;

    if (held !== undefined) {
      const value = state.value(symbol, held.qty);
      if (value > peakValue) peakValue = value;
      // Sell when the position has fallen TRAILING_STOP below its peak since entry.
      const stoppedOut = value * 10_000n <= peakValue * BigInt(Math.round((1 - TRAILING_STOP) * 10_000));
      if (stoppedOut || momentum < EXIT_THRESHOLD) {
        cooldownUntil = state.seq + COOLDOWN_BARS;
        peakValue = 0n;
        const sell: SellInput = { side: 'sell', symbol, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS };
        return [sell];
      }
      return [];
    }

    if (state.seq <= cooldownUntil) return [];
    if (momentum <= ENTRY_THRESHOLD) return [];
    const { caps, fees } = state.hello;
    const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
    let slice = state.cash < byWeight ? state.cash : byWeight;
    if (slice === 0n || slice < BigInt(fees.min_notional_quote_units)) return [];
    peakValue = 0n;
    const buy: BuyInput = { side: 'buy', symbol, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS };
    const orders: OrderInput[] = [buy];
    return orders;
  },
});
