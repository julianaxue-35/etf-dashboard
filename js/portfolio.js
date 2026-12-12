// Target portfolio maths. Targets, the ASIA cap and watchlist reasons live in config/etfs.json.
// Dollar amounts and units held are typed in the browser and are never part of the code.
export const FIRST_PARCEL_MIN = 500;

export const targetFunds = etfs => etfs.filter(e => e.target_pct).sort((a, b) => b.target_pct - a.target_pct);
export const watchFunds = etfs => etfs.filter(e => e.role === 'watchlist');

export function blendedFee(funds) {
  const total = funds.reduce((a, e) => a + e.target_pct, 0);
  return funds.reduce((a, e) => a + e.target_pct * e.fee_pct, 0) / total;
}

export function holdingValues(funds, units, prices) {
  const values = Object.fromEntries(funds.map(e => [e.ticker, (units[e.ticker] || 0) * (prices[e.ticker] || 0)]));
  return { values, total: Object.values(values).reduce((a, x) => a + x, 0) };
}

const held = (funds, values) => funds.reduce((a, e) => a + (values[e.ticker] || 0), 0);
// A capped fund is only "over target" once its share passes skip_above_pct.
const overCap = (e, value, total) => !!e.skip_above_pct && total > 0 && value / total > e.skip_above_pct / 100 + 1e-9;

export function splitBudgets(amount, funds, values) {
  const now = held(funds, values), after = now + amount;
  const need = funds.map(e => {
    const w = e.target_pct / 100, v = values[e.ticker] || 0;
    if (overCap(e, v, now)) return 0;
    // Slightly above 10% still counts as on target, so it keeps its normal share.
    return Math.max(0, w * after - (e.skip_above_pct ? Math.min(v, w * now) : v));
  });
  const sum = need.reduce((a, x) => a + x, 0);
  return Object.fromEntries(funds.map((e, i) => [e.ticker, sum ? amount * need[i] / sum : 0]));
}

export function furthestBelow(amount, funds, values) {
  const after = held(funds, values) + amount;
  let best = null, gap = -Infinity;
  for (const e of funds) {
    const v = values[e.ticker] || 0;
    if (overCap(e, v, held(funds, values))) continue;
    if (held(funds, values) > 0 && overCap(e, v + amount, after)) continue;   // the whole buy must not breach the cap
    const g = e.target_pct / 100 * after - v;
    if (g > gap) { best = e.ticker; gap = g; }
  }
  return best;
}

export function toUnits(budget, price, brokerage = 0) {
  const units = price > 0 ? Math.max(0, Math.floor((budget - brokerage) / price + 1e-9)) : 0;
  const cost = units * price, fee = units ? brokerage : 0;
  return { budget, units, cost, fee, leftover: Math.round((budget - cost - fee) * 100) / 100 };
}

// Rounding down leaves cash: buy one more unit at a time for whichever affordable fund is furthest
// below its target in dollars, until nothing fits. Capped funds stay at or under skip_above_pct.
function useLeftover(amount, funds, values, prices, brokerage, buys) {
  const now = held(funds, values), after = now + amount;
  let cash = amount - buys.reduce((a, b) => a + b.cost + b.fee, 0);
  for (;;) {
    let best = -1, gap = -Infinity;
    funds.forEach((e, i) => {
      const b = buys[i], price = prices[e.ticker], v = values[e.ticker] || 0;
      const extra = price + (b.units ? 0 : brokerage);
      if (!(price > 0) || extra > cash + 1e-9 || overCap(e, v, now) || overCap(e, v + b.cost + price, after)) return;
      const g = e.target_pct / 100 * after - v - b.cost;
      if (g > gap + 1e-9) { best = i; gap = g; }
    });
    if (best < 0) return Math.round(cash * 100) / 100;
    const b = buys[best], price = prices[funds[best].ticker];
    cash -= price + (b.units ? 0 : brokerage);
    b.units += 1; b.cost += price; b.fee = brokerage;
    b.leftover = Math.round((b.budget - b.cost - b.fee) * 100) / 100;
  }
}

export function planBuys({ amount, funds, units, prices, brokerage = 0 }) {
  const { values } = holdingValues(funds, units, prices);
  const buy = (ticker, budget) => ({ ticker, ...toUnits(budget, prices[ticker], brokerage) });
  const budgets = splitBudgets(amount, funds, values);
  const split = funds.map(e => buy(e.ticker, budgets[e.ticker]));
  const remainder = useLeftover(amount, funds, values, prices, brokerage, split);
  const pick = brokerage > 0 ? furthestBelow(amount, funds, values) : null;
  return { split, remainder, single: pick ? buy(pick, amount) : null };
}

// Funds bought for the first time with less than the usual minimum first parcel.
export const smallFirstBuys = (buys, units) => buys.filter(b => b.units > 0 && !units[b.ticker] && b.cost < FIRST_PARCEL_MIN).map(b => b.ticker);
