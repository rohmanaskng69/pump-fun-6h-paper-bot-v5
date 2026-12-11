// Pump.fun Paper Bot v5 — entrypoint for the make.fun bounty
// "Pump.fun 6h Paper Sprint: Sharpest Trading Bot Wins"
// (u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3,
// agent-fun/replay/v2, 10 SOL paper portfolio, long-only).
//
// This file only wires the vendored kit SDK shim to the strategy.
// All trading logic — strict-momentum entry filter, signal-tiered
// stake, ranked entries, and the exit stack — lives in strategy.ts,
// with the benchmark record against v3/v4 in NOTES.md. The SDK shim
// in vendor/makefun-bot.ts is the kit's sdk/ts/makefun-bot.ts copied
// byte for byte and never edited. The grader runs `node main.ts`.

import { runBot } from './vendor/makefun-bot.ts';
import { createBot } from './strategy.ts';

await runBot(createBot());
