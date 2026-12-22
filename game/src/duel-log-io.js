// Developer page support: JSON export / import of a full duel log, and the
// bot-interface reference text shown in the app.
import { duelLogHash } from './duel-engine.js';

/** Serialise a duel log for export (pretty JSON, hash included). */
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

/**
 * Parse and validate an imported duel log. Throws with a readable message when
 * the shape is wrong; re-checks the embedded hash so a tampered log is flagged.
 */
export function importDuelLogJson(text) {
  let log;
  try { log = JSON.parse(text); } catch { throw new Error('not valid JSON'); }
  if (!log || log.app !== 'BotArena') throw new Error('missing "app": "BotArena"');
  if (typeof log.seed !== 'string' || !Array.isArray(log.bots) || log.bots.length !== 2) throw new Error('seed or bots missing');
  if (!Array.isArray(log.orders) || log.orders.length !== 30) throw new Error('orders must hold exactly 30 delivery orders');
  if (!Array.isArray(log.legs) || log.legs.length !== 2 || log.legs.some((l) => !Array.isArray(l.rows) || l.rows.length !== 30)) {
    throw new Error('legs must hold 2 playings of 30 orders');
  }
  const recomputed = duelLogHash(log);
  return { log, hashOk: recomputed === log.hash, recomputed };
}

/** The bot interface, as documented on the developer page. */
export const BOT_INTERFACE_DOC = `// A BotArena bot is a plain object with one function.
// It sees ONLY the visible state — never the opponent's bid.
export const myBot = {
  id: 'my-bot',            // unique, stable: it feeds the seeded streams
  name: 'My Bot',
  // visibleState = {
  //   seed, leg (1|2), seat (0 = Seat 1, wins ties; 1 = Seat 2),
  //   orderIndex (0..29), ordersLeft, size (1..5), ceiling (8..28),
  //   cost (= 3 * size), capacityLeft, myScore,
  //   random()  // your own seeded stream: deterministic per duel
  // }
  // Return one integer bid, or null to pass.
  // Valid only when cost < bid <= ceiling and capacityLeft >= size.
  // Lowest valid bid wins and earns bid - cost; equal bids: Seat 1.
  bid(s) {
    if (s.capacityLeft < s.size) return null;
    const want = s.cost + 2;              // aim for 2 points of profit
    return want <= s.ceiling ? want : null;
  },
};
// Register it in game/src/bots.js (BUILT_IN_BOTS) and it joins the
// arena pickers and the round-robin league. Same seed + same bots
// always reproduce the identical duel log and hash.`;
