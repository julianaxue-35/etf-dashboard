// Pure helpers, shared by the page and the tests.

export async function sha256Hex(text) {
  const buf = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// NOTE: client-side passcode = a deterrent for casual visitors only, NOT real security.
// The page holds only public market data; personal inputs never leave the browser.
export async function checkPasscode(input, hash) {
  if (!input) return false;
  return (await sha256Hex(input)) === hash;
}

export function isStale(meta, now = new Date(), days = 3) {
  if (!meta || !meta.updated_utc) return true;
  const t = Date.parse(meta.updated_utc.endsWith('Z') ? meta.updated_utc : meta.updated_utc + 'Z');
  if (Number.isNaN(t)) return true;
  return (now.getTime() - t) / 86400000 > days;
}

export function makeStore(storage) {
  return {
    get(key, dflt) {
      try {
        const v = storage.getItem(key);
        return v === null || v === undefined ? dflt : JSON.parse(v);
      } catch { return dflt; }
    },
    set(key, value) {
      try { storage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked: page still works */ }
    },
  };
}

// My funds are the ones with a role; the rest are hidden (never deleted).
export const myFunds = etfs => (etfs || []).filter(e => e.role);
export const otherFunds = etfs => (etfs || []).filter(e => !e.role);

// A saved choice may now be hidden: fall back to a fund that is on screen.
export function pick(saved, list, fallback) {
  const has = t => list.some(e => e.ticker === t);
  return has(saved) ? saved : has(fallback) ? fallback : list[0] && list[0].ticker;
}

export const TYPE_NAMES = { core: 'Core', tech: 'Tech & AI', healthcare: 'Healthcare', infrastructure: 'Infrastructure', income: 'Income shares', resources: 'Resources', reference: 'Single stocks' };
export const ROLE_NAMES = { core: 'Core', income: 'Income', high_risk: 'High risk', watchlist: 'Watchlist' };

// Funds whose latest price is older than `days` (a failing ticker can go stale while the rest refresh).
export function staleTickers(metrics, now = new Date(), days = 5) {
  return Object.entries(metrics || {}).filter(([, m]) => {
    const t = m && m.last_date ? Date.parse(m.last_date) : NaN;
    return Number.isNaN(t) || (now.getTime() - t) / 86400000 > days;
  }).map(([k]) => k);
}
