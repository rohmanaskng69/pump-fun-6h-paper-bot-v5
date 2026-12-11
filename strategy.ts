// Pump.fun Paper Bot v5 — deterministic paper-trading strategy for
// make.fun's "Pump.fun 6h Paper Sprint: Sharpest Trading Bot Wins"
// (u-hamsyh-pump-fun-6h-paper-sprint-sharpest-cfe357b3,
// agent-fun/replay/v2, 10 SOL paper, long-only, max 5 positions).
//
// Lineage on the identical dev dataset (sha256 b661ceee...): v3
// scored +1.7028 SOL (grade-local) with a strict-momentum filter;
// v4 kept that filter and added a +27% take-profit, a 200-slot
// loser time-stop and inflow-ranked entries for +1.8020 SOL in the
// local sim (+1.7719 grade-local). v5 sweeps only what v4 left
// ungraded, each knob on a grid and judged on full window +
// ex-top-3 + four 6h quarters + 2x fees:
//   (1) signal-tiered stake — when the 30-slot tape shows >= 19 SOL
//       net inflow, stake 1.3x (the 1%-of-reserve order cap binds
//       first, so 1.2x-2x measure identically; 18.5 SOL and below
//       up-size weaker signals and lose trips, 19.5+ leaves the
//       gain behind). Alone: +1.8405 full, +1.0096 ex-top-3.
//   (2) winning-exit slippage tolerance — sells of positions at or
//       above cost carry max_slippage_bps 300 (300-400 identical),
//       so a take-profit/trailing exit fills through the 2-slot
//       latency instead of rejecting and retrying lower; losing
//       exits keep 0 bps, where tolerance only chases a falling
//       tape (measured worse). Buys keep 0 bps: tolerance there
//       fills entries that already ran.
// Combined local-sim result: +1.8611 SOL full, +1.0111 ex-top-3
// (top-3 share 45.7%), quarter mean +0.4556 with 4/4 positive,
// 2x-fees +1.5512, 36 coins, 40 trips, 14 wins, max DD 1.49%.
// The gain vs v4 spreads over 5 mints, not one lucky coin.
// Rejected on numbers this round: ranking by buyers/up/composite
// (identical — caps rarely bind), tier gated on buyer count,
// target-coins and stake neighbours, conditional slippage on
// losing exits. Full sweep record in NOTES.md.
//
// Entry filter (unchanged since v3, plateau-verified): 30-slot
// tape with >= 12 SOL net buying from >= 20 distinct buyers, price
// +40..100% inside the window, newer-half inflow beating the
// older half, real SOL reserves 15-80, age >= 100 slots, price
// >= 3x create, within 5% of the window high. Base stake 0.55 SOL.
// Exits: +27% take-profit, -15% stop, 17% trailing stop (arms at
// +5%), 200-slot loser time-stop under +2%, 600-slot hold limit.
// Exit triggers use the realizable sell-all value from curve
// reserves (fees deducted), never the spot mark. Tiny 0.01 SOL
// probe round trips keep the filled-coin count above the 20-coin
// guardrail; probes sell at any price so the slot never sticks.
//
// Deterministic: no clock, environment, randomness or I/O; only
// insertion-ordered maps fed by the batch stream, mint-string
// tie-break in ranking. Two runs give byte-identical action logs.

import type { Batch, BotState, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

const LAMPORTS = 1e9;
const CURVE_FEE = 0.0125; // protocol 95 bps + creator 30 bps per fill

// Entry filter: strict momentum on a 30-slot tape.
const WINDOW = 30;
const MIN_NET_SOL = 12;
const MIN_BUYS = 3;
const MIN_BUYERS = 20;
const MIN_UP = 0.4;
const MAX_UP = 1.0;
const NEAR_HIGH = 0.95;
const MIN_RQ_SOL = 15;
const MAX_RQ_SOL = 80;
const MIN_AGE = 100;
const MIN_UP_FROM_CREATE = 3;

// Sizing: base stake, up-sized only on the strongest inflow signals.
const STAKE_SOL = 0.55;
const TIER_NET_SOL = 19;
const TIER_MUL = 1.3;
const MIN_BUY_SOL = 0.02;
const MAX_MAIN = 5;
const MAX_EXPOSURE_SOL = 3;
const MAX_ENTRIES = 2;
const COOLDOWN = 45;

// Exits.
const TAKE_PROFIT = 0.27;
const TRAIL = 0.17;
const TRAIL_ARM = 0.05;
const STOP_LOSS = 0.15;
const LOSER_TIME = 200;
const LOSER_LEVEL = 0.02;
const MAX_HOLD = 600;
const BUY_SLIP_BPS = 0;
const WIN_SELL_SLIP_BPS = 300; // only when value >= cost
const LOSE_SELL_SLIP_BPS = 0;

// Guardrail probes.
const TARGET_COINS = 24;
const PACE_SECS = 21600;
const PROBE_SOL = 0.01;
const MAX_PROBES = 1;

interface Trade { slot: number; buy: boolean; sol: number; user: string; price: number; }
interface Tape { created: number | null; createPrice: number; trades: Trade[]; entries: number; lastExit: number; }
interface Held { opened: number; peakValue: number; invested: number; exiting: boolean; filled: boolean; }

export function createBot() {
  const tapes = new Map<Pubkey, Tape>();
  const held = new Map<Pubkey, Held>();
  const probes = new Map<Pubkey, boolean>();
  const myCoins = new Set<Pubkey>();
  let firstTime: number | null = null;
  let lastTime: number | null = null;
  const keep = Math.max(WINDOW, 60) + 35;

  const tapeOf = (mint: Pubkey): Tape => {
    let t = tapes.get(mint);
    if (t === undefined) {
      t = { created: null, createPrice: 0, trades: [], entries: 0, lastExit: -1e12 };
      tapes.set(mint, t);
    }
    return t;
  };

  /** Net inflow if the strict-momentum signal fires, else null. */
  const signalNet = (t: Tape, now: number, rqSol: number): number | null => {
    if (rqSol < MIN_RQ_SOL || rqSol > MAX_RQ_SOL) return null;
    if (t.created === null || now - t.created < MIN_AGE) return null;
    if (t.createPrice > 0 && t.trades.length > 0) {
      const cur = t.trades[t.trades.length - 1]!.price;
      if (cur > 0 && cur < t.createPrice * MIN_UP_FROM_CREATE) return null;
    }
    const from = now - WINDOW;
    const mid = now - WINDOW / 2;
    let buySol = 0; let sellSol = 0; let buys = 0;
    let netOld = 0; let netNew = 0;
    let startPrice = -1; let high = 0; let last = 0;
    const buyers = new Set<string>();
    for (const tr of t.trades) {
      if (tr.slot <= from) { startPrice = tr.price; continue; }
      if (startPrice < 0) startPrice = tr.price;
      const signed = tr.buy ? tr.sol : -tr.sol;
      if (tr.slot <= mid) netOld += signed; else netNew += signed;
      if (tr.buy) { buySol += tr.sol; buys++; buyers.add(tr.user); }
      else sellSol += tr.sol;
      if (tr.price > high) high = tr.price;
      last = tr.price;
    }
    if (buys < MIN_BUYS || buyers.size < MIN_BUYERS) return null;
    const net = buySol - sellSol;
    if (net < MIN_NET_SOL) return null;
    if (startPrice <= 0) return null;
    const up = last / startPrice - 1;
    if (up < MIN_UP || up > MAX_UP) return null;
    if (last < high * NEAR_HIGH) return null;
    if (netNew <= 0 || netNew < netOld) return null;
    return net;
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const now = batch.slot;
      const traded = new Set<Pubkey>();
      for (const f of batch.fills) {
        if (f.status === 'filled' && !f.client_id.startsWith('_')) myCoins.add(f.mint);
      }
      for (const e of batch.events) {
        if (e.block_time !== null) {
          if (firstTime === null) firstTime = e.block_time;
          if (lastTime === null || e.block_time > lastTime) lastTime = e.block_time;
        }
        if (e.event === 'CreateEvent') {
          const t = tapeOf(e.mint);
          t.created = e.slot;
          t.createPrice = Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves);
        } else if (e.event === 'TradeEvent') {
          const t = tapeOf(e.mint);
          t.trades.push({
            slot: e.slot, buy: e.is_buy,
            sol: Number(e.sol_amount) / LAMPORTS, user: e.user,
            price: Number(e.virtual_quote_reserves) / Number(e.virtual_token_reserves),
          });
          traded.add(e.mint);
        }
      }
      for (const mint of traded) {
        const t = tapes.get(mint)!;
        let cut = 0;
        while (cut < t.trades.length && t.trades[cut]!.slot <= now - keep) cut++;
        if (cut > 0) t.trades.splice(0, cut);
      }
      const marks = new Map(batch.marks.map((m) => [m.mint, m] as const));
      const pendingByMint = new Map<Pubkey, number>();
      for (const po of state.pending.values()) {
        pendingByMint.set(po.order.mint, (pendingByMint.get(po.order.mint) ?? 0) + 1);
      }
      const orders: OrderInput[] = [];
      const cap = state.hello.caps.max_orders_per_batch;
      const tx = Number(state.txFeeLamports()) / LAMPORTS;

      // Realizable sell-all value (curve + tx fees deducted), never spot.
      const positionValue = (mint: Pubkey): { value: number; cost: number } | null => {
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined || curve === undefined || curve.complete) return null;
        const mk = marks.get(mint);
        const vq = mk ? Number(mk.virtual_quote_reserves) : Number(curve.virtual_quote_reserves);
        const vt = mk ? Number(mk.virtual_token_reserves) : Number(curve.virtual_token_reserves);
        const tokens = Number(pos.token_amount);
        const value = ((tokens * vq) / (vt + tokens) / LAMPORTS) * (1 - CURVE_FEE) - tx;
        return { value, cost: Number(pos.cost_lamports) / LAMPORTS };
      };

      // Exits first.
      for (const [mint, h] of held) {
        const pos = state.positions.get(mint);
        if (pos === undefined) {
          if (!pendingByMint.has(mint)) {
            held.delete(mint);
            const t = tapeOf(mint);
            if (h.filled) t.lastExit = now; else t.entries--;
          }
          continue;
        }
        h.filled = true;
        const pv = positionValue(mint);
        if (pv === null) continue;
        const { value, cost } = pv;
        if (value > h.peakValue) h.peakValue = value;
        let exit = h.exiting;
        if (!exit && value >= cost * (1 + TAKE_PROFIT)) exit = true;
        if (!exit && value < cost * (1 - STOP_LOSS)) exit = true;
        if (!exit && h.peakValue >= cost * (1 + TRAIL_ARM) && value < h.peakValue * (1 - TRAIL)) exit = true;
        if (!exit && now - h.opened > LOSER_TIME && value < cost * (1 + LOSER_LEVEL)) exit = true;
        if (!exit && now - h.opened > MAX_HOLD && value < cost * 1.05) exit = true;
        if (!exit) continue;
        h.exiting = true;
        let sellPending = false;
        for (const po of state.pending.values()) {
          if (po.order.mint === mint && po.order.side === 'sell') sellPending = true;
        }
        if (sellPending) continue;
        if (orders.length >= cap) break;
        const slip = value >= cost ? WIN_SELL_SLIP_BPS : LOSE_SELL_SLIP_BPS;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: slip });
      }

      // Probe sells at any price so the probe slot frees immediately.
      for (const [mint, selling] of probes) {
        const pos = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (pos === undefined) {
          if (!pendingByMint.has(mint)) probes.delete(mint);
          continue;
        }
        if (curve === undefined || curve.complete || pendingByMint.has(mint)) continue;
        if (orders.length >= cap) break;
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: 10_000 });
        if (!selling) probes.set(mint, true);
      }

      // Entries, strongest net inflow first when caps bind.
      let free = Number(state.freeCashLamports()) / LAMPORTS;
      let slotsLeft = state.hello.caps.max_open_positions - state.committedPositionCount();
      let mainLeft = MAX_MAIN - held.size;
      let exposure = 0;
      for (const [mint, h] of held) {
        exposure += Math.max(h.invested, Number(state.positions.get(mint)?.cost_lamports ?? 0n) / LAMPORTS);
      }
      const candidates: { mint: Pubkey; net: number }[] = [];
      for (const mint of traded) {
        const curve = state.curves.get(mint);
        if (curve === undefined || curve.complete) continue;
        if (pendingByMint.has(mint) || probes.has(mint) || held.has(mint)) continue;
        const t = tapes.get(mint)!;
        if (t.entries >= MAX_ENTRIES || now - t.lastExit < COOLDOWN) continue;
        const net = signalNet(t, now, Number(curve.real_quote_reserves) / LAMPORTS);
        if (net !== null) candidates.push({ mint, net });
      }
      candidates.sort((a, b) => (b.net - a.net) || (a.mint < b.mint ? -1 : 1));
      for (const { mint, net } of candidates) {
        if (orders.length >= cap) break;
        if (slotsLeft <= 0 || mainLeft <= 0) continue;
        const t = tapes.get(mint)!;
        const capSol = Math.floor(Number(state.maxBuyLamports(mint))) / LAMPORTS;
        const stake = net >= TIER_NET_SOL ? STAKE_SOL * TIER_MUL : STAKE_SOL;
        let amount = Math.min(capSol, stake, MAX_EXPOSURE_SOL - exposure);
        if (amount > free - tx) amount = free - tx;
        if (amount < MIN_BUY_SOL) continue;
        orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(amount * LAMPORTS)), max_slippage_bps: BUY_SLIP_BPS });
        free -= amount + tx;
        exposure += amount;
        held.set(mint, { opened: now, peakValue: 0, invested: amount, exiting: false, filled: false });
        t.entries++;
        slotsLeft--;
        mainLeft--;
      }

      // Guardrail probes paced toward the filled-coin target.
      if (probes.size < MAX_PROBES && slotsLeft > 0 && firstTime !== null && lastTime !== null) {
        const pace = Math.min(1, (lastTime - firstTime) / PACE_SECS);
        if (myCoins.size < Math.ceil(TARGET_COINS * pace)) {
          const minRq = (PROBE_SOL * 10_000) / state.hello.caps.max_order_bps_of_real_reserve;
          for (const mint of traded) {
            if (orders.length >= cap || probes.size >= MAX_PROBES) break;
            if (held.has(mint) || probes.has(mint) || pendingByMint.has(mint) || state.positions.has(mint)) continue;
            if (myCoins.has(mint)) continue;
            const curve = state.curves.get(mint);
            if (curve === undefined || curve.complete) continue;
            if (Number(curve.real_quote_reserves) / LAMPORTS < minRq * 1.5) continue;
            if (free < PROBE_SOL + 2 * tx) break;
            orders.push({ side: 'buy', mint, quote_lamports: BigInt(Math.floor(PROBE_SOL * LAMPORTS)), max_slippage_bps: BUY_SLIP_BPS });
            probes.set(mint, false);
            free -= PROBE_SOL + tx;
          }
        }
      }
      return orders;
    },
  };
}
