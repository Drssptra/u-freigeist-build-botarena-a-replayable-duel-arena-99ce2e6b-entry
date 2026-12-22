// BotArena duel engine: sealed-bid delivery orders, exactly as the brief lays out.
// 30 orders (size 1-5, ceiling 8-28) · 24 capacity each · cost 3/unit · lowest valid
// bid wins · equal bids go to seat 1 (fixed priority) · the same 30 orders are played
// twice with seats swapped and capacity reset to 24 for the second playing.
// Everything is seeded: no Math.random, no Date, anywhere in duel logic.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 0; // seat index 0 ("Seat 1") wins every equal-bid tie

/** Hash any seed text into a uint32 (FNV-1a). */
export function hashSeedText(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic PRNG (mulberry32) from a uint32 seed. */
export function seededRng(seedUint) {
  let a = seedUint >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The 30 delivery orders for a seed. Size 1-5 units; ceiling 8-28 points, drawn
 * around the order's cost so most orders can pay, but some big orders carry a
 * ceiling at or under cost and then no valid bid exists (they go to nobody).
 */
export function generateOrders(seed) {
  const rng = seededRng(hashSeedText('orders:' + seed));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const cost = COST_PER_UNIT * size;
    const spread = Math.floor(rng() * 17) - 3; // -3 .. +13 over cost
    const ceiling = Math.max(8, Math.min(28, cost + spread));
    orders.push({ index: i, size, ceiling, cost });
  }
  return orders;
}

/** Why a bid is or is not valid. Returns {valid, reason}. Pass is bid === null. */
export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, pass: true, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not a whole number' };
  if (capacityLeft < order.size) return { valid: false, reason: 'not enough capacity (' + capacityLeft + ' < ' + order.size + ')' };
  if (bid <= order.cost) return { valid: false, reason: 'bid ' + bid + ' is not above cost ' + order.cost };
  if (bid > order.ceiling) return { valid: false, reason: 'bid ' + bid + ' is above ceiling ' + order.ceiling };
  return { valid: true, reason: 'valid' };
}

/**
 * Play one leg: `seatBots[0]` sits in Seat 1 (tie priority), `seatBots[1]` in Seat 2.
 * Each bot is called with only its visible state and returns a bid or null (pass).
 * The engine hands each bot its own seeded random stream, so even a pseudo-random
 * bot replays identically from the duel seed.
 */
export function playLeg(orders, seatBots, seed, leg) {
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const wins = [0, 0];
  const streams = seatBots.map((bot, seat) =>
    seededRng(hashSeedText('bot:' + seed + ':' + leg + ':' + seat + ':' + bot.id)));
  const rows = [];
  for (const order of orders) {
    const bids = seatBots.map((bot, seat) => {
      const visibleState = {
        seed, leg, seat,
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        capacityLeft: capacity[seat],
        myScore: score[seat],
        random: streams[seat],
      };
      const raw = bot.bid(visibleState);
      return raw === undefined ? null : raw;
    });
    const checks = bids.map((bid, seat) => validateBid(bid, order, capacity[seat]));
    let winnerSeat = -1;
    let why;
    const validSeats = [0, 1].filter((seat) => checks[seat].valid);
    if (validSeats.length === 0) {
      why = 'no valid bid — order goes to nobody';
    } else if (validSeats.length === 1) {
      winnerSeat = validSeats[0];
      const other = 1 - winnerSeat;
      why = checks[other].pass
        ? seatBots[other].name + ' passed; only valid bid wins'
        : seatBots[other].name + ' bid invalid (' + checks[other].reason + '); only valid bid wins';
    } else if (bids[0] === bids[1]) {
      winnerSeat = SEAT_PRIORITY;
      why = 'equal bids ' + bids[0] + ' — fixed Seat 1 priority decides';
    } else {
      winnerSeat = bids[0] < bids[1] ? 0 : 1;
      why = 'lowest valid bid wins (' + bids[winnerSeat] + ' < ' + bids[1 - winnerSeat] + ')';
    }
    let profit = 0;
    if (winnerSeat >= 0) {
      profit = bids[winnerSeat] - order.cost;
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
      wins[winnerSeat] += 1;
    }
    rows.push({
      leg, orderIndex: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      bids, bidNotes: checks.map((c) => (c.valid ? 'valid' : c.reason)),
      winnerSeat, winnerId: winnerSeat >= 0 ? seatBots[winnerSeat].id : null,
      profit, why,
      capacityAfter: [...capacity], scoreAfter: [...score],
    });
  }
  return { leg, seatIds: seatBots.map((b) => b.id), rows, score, capacityLeft: capacity, wins };
}

/**
 * A full duel: the same 30 orders twice, seats swapped, capacity reset to 24.
 * botA starts in Seat 1 for leg 1; botB takes Seat 1 (and tie priority) in leg 2.
 * Returns the complete, JSON-serialisable duel log plus its short hash.
 */
export function runDuel(botA, botB, seed) {
  const cleanSeed = String(seed ?? 'ARENA-42').trim() || 'ARENA-42';
  const orders = generateOrders(cleanSeed);
  const legs = [
    playLeg(orders, [botA, botB], cleanSeed, 1),
    playLeg(orders, [botB, botA], cleanSeed, 2),
  ];
  const totals = {
    [botA.id]: legs[0].score[0] + legs[1].score[1],
    [botB.id]: legs[0].score[1] + legs[1].score[0],
  };
  const orderWins = {
    [botA.id]: legs[0].wins[0] + legs[1].wins[1],
    [botB.id]: legs[0].wins[1] + legs[1].wins[0],
  };
  const totalA = totals[botA.id];
  const totalB = totals[botB.id];
  const log = {
    app: 'BotArena', logVersion: 1, seed: cleanSeed,
    bots: [{ id: botA.id, name: botA.name }, { id: botB.id, name: botB.name }],
    rules: { orders: ORDERS_PER_DUEL, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT, tiePriority: 'Seat 1' },
    orders, legs, totals, orderWins,
    result: totalA === totalB ? 'draw' : totalA > totalB ? botA.id : botB.id,
  };
  log.hash = duelLogHash(log);
  return log;
}

/** Short stable hash of a duel log (cyrb53 over its canonical JSON, hash field excluded). */
export function duelLogHash(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).slice(0, 10);
}
