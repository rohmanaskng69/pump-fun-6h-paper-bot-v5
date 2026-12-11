# Pump.fun Paper Bot v5 — notes

Bounty: Pump.fun 6h Paper Sprint: Sharpest Trading Bot Wins
(`u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3`,
pumpfun-replay/v2, 10 SOL paper, net PnL ranking, ≥20 coins with
≥0.01 SOL round trips, max drawdown ≤50%).

## Strategy in one paragraph

Buy only strict momentum: a coin whose last 30 slots show ≥12 SOL
net buying from ≥20 distinct buyers, price +40–100% inside the
window and still accelerating (newer-half inflow beats older
half), real SOL reserves 15–80, age ≥100 slots, price ≥3× create
and within 5% of the window high. Base stake 0.55 SOL, up-sized
1.3× only when net inflow ≥19 SOL (the 1%-of-reserve order cap
binds first). Simultaneous signals rank by net inflow. Exits:
+27% take-profit, −15% stop, 17% trailing stop (arms +5%),
200-slot loser time-stop under +2%, 600-slot hold limit; winning
exits tolerate 300 bps slippage so they fill through latency,
losing exits and all buys carry 0 bps. Exit triggers use the
realizable sell-all value from curve reserves, never spot mark.
0.01 SOL probes keep the coin count above the guardrail.
Deterministic: no clock/env/random/IO, insertion-ordered maps,
mint tie-break.

## Benchmark (identical dev dataset sha256 b661ceee…15a9)

Local sim (faithful port; grade-local authoritative), full window
+ ex-top-3 + four 6h quarters + 2× fees:

| version | full | ex-top-3 | meanQ | 2× fees | coins/trips | max DD |
|---|---|---|---|---|---|---|
| v3 | +1.7024 | +0.8860 | +0.4160 | +1.4635 | 36/40 | 1.53% |
| v4 (TP27 + loser200 + rank) | +1.8020 | +0.9667 | +0.4409 | +1.4977 | 36/40 | 1.52% |
| v5 tier≥19 alone | +1.8405 | +1.0096 | +0.4505 | +1.5313 | 36/40 | 1.49% |
| **v5 champion (+win-slip300)** | **+1.8611** | **+1.0111** | **+0.4556** | **+1.5512** | **36/40** | **1.49%** |

All four quarters positive in every version; champion min quarter
+0.1595 SOL. Gain vs v4 (+0.0591) spreads over 5 mints
(+0.0454/+0.0145/+0.0043/+0.0001/−0.0052); top-3 share 45.7%.

Grade-local (official kit, `--driver process --worktree`, twice,
byte-identical): **net PnL +1.860250 SOL**, ex-top-3 +1.010313,
36 distinct mints, 40 round trips, 78 fills, win rate 35%,
max drawdown 1.489%, valid=true,
action_log_sha256 `6be5f948a315805ead85fbf8a42dd625ce8ea603efafb9360da2e4222aca63a6`.
Beats v4 grade (+1.771862) and v3 grade (+1.7028) on the same data.

## Sweep record (this round, ~90 combos)

Kept: tier threshold 19 SOL (18.5 and below up-size weaker
signals and lose a trip: +1.7239; 19.5: +1.8062; multiplier
1.2–2.0 identical because the reserve cap binds, 1.1/1.15 worse);
winning-exit slippage 300 bps (300–400 identical plateau;
100–200: +1.8399; unconditional 300: +1.8605, conditional on
value ≥ cost: +1.8611).
Rejected: slippage tolerance on losing exits (chases falling
tape), ranking by buyers/composite/per-buyer (identical — caps
rarely bind), tier gated on buyer count (≥25 kills the gain),
target-coins 22/26, stake 0.53/0.54, TP 28%, loser-time 180/220,
cooldown neighbours (identical), and every entry-filter loosening
tested in v4 (net/buyers/rise/window/age/reserve/near-high all
worse or identical; NEAR_HIGH ≥0.97 collapses).

## Caveats

- Stress test (`--stress 20`, shuffled-surrogate copies): median -0.6723 SOL, 17/20 copies lost, dev above 20/20
  — v2/v3 fail it the same way, because shuffling destroys
  momentum continuation by construction. The dev window is one
  sample; honest final-window expectation is the 6h quarter mean
  (+0.4556 SOL), not the full-window +1.86.
- Tier threshold 19 is a discrete signal boundary, not a smooth
  plateau: neighbouring thresholds measure lower (but still ≥ v4
  at 19.5). The mechanism (up-size only the strongest inflow,
  capped by reserve) is the claim, not the exact 19.
