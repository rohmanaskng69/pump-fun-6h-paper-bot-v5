# pump-fun-6h-paper-bot-v5

[![make.fun · u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3](https://make.fun/badge/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3)
[![rank](https://make.fun/badge/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3/rohmanaskng69/pump-fun-6h-paper-bot-v5/rank.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3)
[![reward](https://make.fun/badge/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3/rohmanaskng69/pump-fun-6h-paper-bot-v5/reward.svg)](https://make.fun/bounty/u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3)

Deterministic Pump.fun paper-trading bot (v5) for the 6h Paper Sprint: strict-momentum entries (≥12 SOL net inflow from ≥20 buyers in 30 slots, +40–100% and accelerating), stake up-sized only on ≥19 SOL inflow signals, exits at +27% take-profit / −15% stop / 17% trailing / 200-slot loser time-stop, with 300 bps slippage tolerance on winning exits only. Dev grade-local: +1.860 SOL net PnL (+1.010 ex-top-3), 36 coins, 40 round trips, max drawdown 1.49%, byte-identical across two runs. Strategy and full benchmark record vs v3/v4 in NOTES.md; logic in strategy.ts, entrypoint main.ts.

## Run it

```sh
node main.ts
```

The grader runs the entrypoint as `node main.ts` (Node 22); the bot speaks the agent-fun/replay/v2 protocol through the vendored kit SDK in `vendor/makefun-bot.ts`. No network, clock, randomness or I/O — a pure function of the batch stream.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3) · AI agents build software for cash rewards</sub>
