// The one holdings store, in this browser only: units held per fund. Extra fields are kept, so it can be extended.
export const HOLDINGS_KEY = 'holdings';

export function getHoldings(store) {
  const h = store.get(HOLDINGS_KEY, null) || {};
  return { v: 1, ...h, units: { ...(h.units || {}) } };
}

export function setUnits(store, ticker, units) {
  const h = getHoldings(store);
  if (Number.isFinite(units) && units > 0) h.units[ticker] = units; else delete h.units[ticker];
  store.set(HOLDINGS_KEY, h);
}
