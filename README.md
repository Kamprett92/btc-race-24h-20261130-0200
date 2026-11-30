[![make.fun · btc-race-24h-20261130-0200](https://make.fun/badge/btc-race-24h-20261130-0200.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261130-0200/Kamprett92/btc-race-24h-20261130-0200/rank.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261130-0200/Kamprett92/btc-race-24h-20261130-0200/reward.svg)](https://make.fun/bounty/btc-race-24h-20261130-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261130-0200)

# Rally Rider — a slow-momentum cbBTC bot

A bot for the make.fun bounty `btc-race-24h-20261130-0200` ("Race a BTC trading bot live for 24 hours"). It trades Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute bars, long only, starting with 1,000 USDC of paper money.

## Strategy

On 1-minute bars Bitcoin is mostly noise — the dev window's 1-minute returns have a lag-1 autocorrelation near zero and 24.6% of its bars are flat — but its multi-hour swings are real. So the bot sits in cash most of the time and only buys a move that is already large on a slow clock, then rides it behind a trailing stop:

- **Entry:** the close is more than **0.5% above the close 90 bars ago**. Buys with all the cash, one order.
- **Exit:** the whole position when its value falls **1% below its peak since entry** (trailing stop, which also acts as the stop-loss), or when 90-minute momentum turns below **−0.5%**. After an exit it waits **30 bars** before buying again.
- **No take-profit:** the trailing stop lets a real rally run.
- **No mean reversion:** buying dips against a 60–240 minute average lost $57–67 on the dev window — this market trends intraday and punishes catching knives.

Parameters were checked on rolling 12-hour sub-windows of the dev window, not just the full window: neighbouring settings (lookback 75–105 min, threshold 0.5–0.7%, trailing stop 1–1.5%) all land within a few dollars of each other.

## Dev-window result

Graded with the kit's own harness (`makefun grade-local --kit <kit> --bot . --driver process --worktree`):

- **Net PnL: +21.946568 USDC** (return +2.19%, final equity $1,021.95)
- **Trades: 2** (one round trip: bought bar 823 at ~$58,974, sold bar 1301 at ~$60,234)
- **Max drawdown: 0.91%** (0.009099244)
- **Fees: 0.808943 USDC**; at 2× fees net PnL is still +$21.13
- **Guardrails met** (≥1 trade, drawdown ≤25%); exposure 35%
- **Deterministic:** the harness ran the bot twice and the L1 regrade reproduced the action log byte for byte (`action_log_sha256 1c74414a481f3b56f152dbe9d6a1b10b4edc7ce2c5799890830e227c14490a2a`, `result_sha256 69e104936787ba3368bd20482e52dd25058d708bd5f805c03732a18fc4dfd504`)

For comparison, every house baseline loses on this dev window: buy-and-hold −$2.77, momentum −$3.26, RSI-Bollinger −$48.08, EMA-cross −$86.30 (58 trades, $22.03 in fees).

## How to run

```sh
node main.ts   # Node 22; speaks agent-fun/bars-replay/v1 on stdin/stdout
```

No dependencies beyond the Node standard library plus `vendor/makefun-bars.ts` (a byte-identical copy of the kit's SDK shim). No network, no clock, no files outside the repository — the same bars always give the same orders.

## Files

- `main.ts` — the bot
- `vendor/makefun-bars.ts` — the kit's bars-replay SDK shim, copied unchanged
- `LICENSE` — MIT

## Notes / risks

- The dev profit comes from a single trade on the window's one big rally; on a flat or choppy race window the bot may trade rarely and finish near zero. That is the design trade-off: it refuses to pay ~40 bps round-trip costs chasing 1-minute noise.
- A 1% trailing stop can be whipsawed by a sharp intraday pullback inside a rally; the 30-bar cooldown limits re-entry chasing.
- If no 90-minute move over 0.5% occurs in the race window, the bot makes no trade and fails the 1-trade guardrail — unlikely for BTC over 24 hours, but possible in a dead-flat window.
