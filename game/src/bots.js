// Built-in deterministic bots. A bot is a plain object with a bid function:
//   bid(visibleState) -> integer bid | null (pass)
// visibleState = { seed, leg, seat, orderIndex, ordersLeft, size, ceiling, cost,
//                  capacityLeft, myScore, random }  — random() is the bot's own
// seeded stream from the engine, so pseudo-random bots still replay exactly.
// A bid only counts when cost < bid <= ceiling and capacityLeft >= size.

const clampBid = (want, s) => {
  const bid = Math.min(s.ceiling, Math.max(s.cost + 1, Math.round(want)));
  return bid > s.cost && bid <= s.ceiling && s.capacityLeft >= s.size ? bid : null;
};
const headroom = (s) => s.ceiling - s.cost; // most profit this order can pay

/** Sprint — bids cost+1/+2 on everything it can carry: pure volume, thin profit. */
export function sprintBot() {
  return {
    id: 'sprint', name: 'Sprint', color: '#ffb02e', tagline: 'cost+1/+2, every order, pure volume',
    bid: (s) => clampBid(s.cost + (s.size <= 2 ? 1 : 2), s),
  };
}

/** Marge — holds out for margin: wants ~1.7 points per unit, passes thin orders. */
export function margeBot() {
  return {
    id: 'marge', name: 'Marge', color: '#ff5d8f', tagline: 'margin first, passes thin orders',
    bid: (s) => {
      const want = Math.max(3, Math.round(s.size * 1.25));
      if (headroom(s) < want) return null;
      return clampBid(s.cost + want, s);
    },
  };
}

/**
 * Taktik — adapts to remaining capacity vs orders left. Plenty of capacity per
 * remaining order: bid low to spend it. Capacity scarce: demand real margin.
 * v2 prices scarcity smoothly and stops wasting capacity on 1-point big orders.
 */
export function taktikBot(version = 1) {
  return {
    id: version === 2 ? 'taktik-v2' : 'taktik',
    name: version === 2 ? 'Taktik v2' : 'Taktik v1',
    color: version === 2 ? '#37e0a0' : '#2ec5ff',
    tagline: version === 2 ? 'scarcity-priced, density-aware' : 'adapts to capacity vs orders left',
    bid: (s) => {
      if (headroom(s) < 1) return null;
      const perOrder = s.capacityLeft / Math.max(1, s.ordersLeft); // units it can spend per order left
      if (version === 1) {
        if (perOrder >= 1.6) return clampBid(s.cost + 2, s);          // rich: spend it
        if (perOrder >= 0.9) return clampBid(s.cost + 3, s);          // balanced
        return headroom(s) >= 5 ? clampBid(s.cost + 5, s) : null;     // scarce: margin or pass
      }
      // v2: target profit per unit rises as capacity gets scarcer; big orders
      // must pay more per unit than small ones to be worth the capacity.
      const scarcity = Math.max(0, 1.5 - perOrder);                    // 0 rich .. ~1.5 starved
      const perUnit = 0.95 + scarcity * 1.25 + (s.size >= 4 ? 0.25 : 0);
      const want = Math.max(1, Math.round(s.size * perUnit));
      if (headroom(s) < want && perOrder < 1.2) return null;
      return clampBid(s.cost + Math.min(want, Math.max(1, headroom(s))), s);
    },
  };
}

/** Zufall-fix — seeded pseudo-random profit target, passes about one order in six. */
export function zufallFixBot() {
  return {
    id: 'zufall-fix', name: 'Zufall-fix', color: '#b78bff', tagline: 'seeded pseudo-random bids',
    bid: (s) => {
      if (headroom(s) < 1) return null;
      if (s.random() < 0.16) return null;
      const r = s.random(); const profit = 1 + Math.floor(r * r * Math.max(1, headroom(s)));
      return clampBid(s.cost + profit, s);
    },
  };
}

/** Dichte — value density: only bids when the ceiling pays well per capacity unit. */
export function dichteBot() {
  return {
    id: 'dichte', name: 'Dichte', color: '#ffe45e', tagline: 'only dense value per capacity unit',
    bid: (s) => {
      const density = headroom(s) / s.size;
      if (density < 0.9) return null;
      return clampBid(s.cost + Math.max(2, Math.ceil(s.size * 1.1)), s);
    },
  };
}

/** Endspurt — hoards capacity early, then sprints through the last ten orders. */
export function endspurtBot() {
  return {
    id: 'endspurt', name: 'Endspurt', color: '#ff7a45', tagline: 'hoards early, sprints late',
    bid: (s) => {
      if (headroom(s) < 1) return null;
      if (s.ordersLeft > 12) return headroom(s) >= 5 ? clampBid(s.cost + 4, s) : null;
      if (s.ordersLeft > 6) return clampBid(s.cost + 3, s);
      return clampBid(s.cost + 1, s);
    },
  };
}

/** Every built-in bot that plays in the arena and the round-robin league. */
export const BUILT_IN_BOTS = [sprintBot(), margeBot(), taktikBot(1), zufallFixBot(), dichteBot(), endspurtBot()];

/** Look a built-in bot up by id (Taktik v2 included for version comparison). */
export function botById(id) {
  if (id === 'taktik-v2') return taktikBot(2);
  return BUILT_IN_BOTS.find((b) => b.id === id) ?? BUILT_IN_BOTS[0];
}
