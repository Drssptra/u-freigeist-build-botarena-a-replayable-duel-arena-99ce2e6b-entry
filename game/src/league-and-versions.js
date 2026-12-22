// Leaderboard (round-robin) and bot-version comparison, both driven by runDuel.
import { runDuel } from './duel-engine.js';
import { BUILT_IN_BOTS, botById } from './bots.js';

/**
 * Round-robin league: every pair meets in both seat orders (A-vs-B and B-vs-A,
 * each a full two-leg duel on its own seed). League points 3 win / 1 draw / 0 loss.
 */
export function runRoundRobinLeague(baseSeed = 'LEAGUE-7') {
  const table = new Map(BUILT_IN_BOTS.map((b) => [b.id, {
    id: b.id, name: b.name, color: b.color, played: 0, wins: 0, draws: 0, losses: 0,
    points: 0, scoreFor: 0, scoreAgainst: 0, orderWins: 0,
  }]));
  const fixtures = [];
  for (let i = 0; i < BUILT_IN_BOTS.length; i++) {
    for (let j = 0; j < BUILT_IN_BOTS.length; j++) {
      if (i === j) continue;
      const a = BUILT_IN_BOTS[i];
      const b = BUILT_IN_BOTS[j];
      const seed = baseSeed + '-' + a.id + '-vs-' + b.id;
      const log = runDuel(a, b, seed);
      fixtures.push({ a: a.id, b: b.id, seed, hash: log.hash, totals: log.totals, result: log.result });
      const ta = table.get(a.id);
      const tb = table.get(b.id);
      ta.played += 1; tb.played += 1;
      ta.scoreFor += log.totals[a.id]; ta.scoreAgainst += log.totals[b.id];
      tb.scoreFor += log.totals[b.id]; tb.scoreAgainst += log.totals[a.id];
      ta.orderWins += log.orderWins[a.id]; tb.orderWins += log.orderWins[b.id];
      if (log.result === 'draw') { ta.draws += 1; tb.draws += 1; ta.points += 1; tb.points += 1; }
      else if (log.result === a.id) { ta.wins += 1; tb.losses += 1; ta.points += 3; }
      else { tb.wins += 1; ta.losses += 1; tb.points += 3; }
    }
  }
  const rows = [...table.values()]
    .map((r) => ({ ...r, avgScore: r.played ? r.scoreFor / r.played : 0, diff: r.scoreFor - r.scoreAgainst }))
    .sort((x, y) => y.points - x.points || y.diff - x.diff || y.avgScore - x.avgScore || x.name.localeCompare(y.name));
  return { baseSeed, rows, fixtures };
}

/**
 * Version comparison: bot X and bot Y face the same three opponents on the same
 * seeds. Reports totals per opponent and every order whose winner or profit
 * changed between the two versions (leg, order, both bids, both outcomes).
 */
export function compareBotVersions(idX = 'taktik', idY = 'taktik-v2', opponentIds = ['sprint', 'marge', 'dichte'], seeds = ['CMP-11', 'CMP-23']) {
  const botX = botById(idX);
  const botY = botById(idY);
  const matchups = [];
  let totalX = 0;
  let totalY = 0;
  let changedOrders = 0;
  for (const opponentId of opponentIds) {
    const opponent = botById(opponentId);
    for (const seed of seeds) {
      const logX = runDuel(botX, opponent, seed);
      const logY = runDuel(botY, opponent, seed);
      totalX += logX.totals[botX.id];
      totalY += logY.totals[botY.id];
      const changed = [];
      for (let leg = 0; leg < 2; leg++) {
        for (let i = 0; i < 30; i++) {
          const rx = logX.legs[leg].rows[i];
          const ry = logY.legs[leg].rows[i];
          // The versioned bot sits in Seat 1 in leg 1, Seat 2 in leg 2.
          const seat = leg === 0 ? 0 : 1;
          const wonX = rx.winnerSeat === seat;
          const wonY = ry.winnerSeat === seat;
          const profitX = wonX ? rx.profit : 0;
          const profitY = wonY ? ry.profit : 0;
          if (wonX !== wonY || profitX !== profitY || rx.bids[seat] !== ry.bids[seat]) {
            changed.push({
              leg: leg + 1, order: i + 1, size: rx.size, ceiling: rx.ceiling,
              bidX: rx.bids[seat], bidY: ry.bids[seat],
              oppBidX: rx.bids[1 - seat], oppBidY: ry.bids[1 - seat],
              outcomeX: wonX ? '+' + profitX : 'lost', outcomeY: wonY ? '+' + profitY : 'lost',
              profitX, profitY,
            });
          }
        }
      }
      changedOrders += changed.length;
      matchups.push({
        opponent: opponent.name, opponentId, seed,
        scoreX: logX.totals[botX.id], scoreY: logY.totals[botY.id],
        oppVsX: logX.totals[opponentId], oppVsY: logY.totals[opponentId],
        hashX: logX.hash, hashY: logY.hash, changed,
      });
    }
  }
  return { botX: { id: botX.id, name: botX.name }, botY: { id: botY.id, name: botY.name }, seeds, matchups, totalX, totalY, changedOrders };
}
