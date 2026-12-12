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

export function isStale(meta, now = new Date(), days = 9) {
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
export const roleLabel = e => e.role_label || ROLE_NAMES[e.role] || '–';

// Funds whose latest price is older than `days` (a failing ticker can go stale while the rest refresh).
export function staleTickers(metrics, now = new Date(), days = 10) {
  return Object.entries(metrics || {}).filter(([, m]) => {
    const t = m && m.last_date ? Date.parse(m.last_date) : NaN;
    return Number.isNaN(t) || (now.getTime() - t) / 86400000 > days;
  }).map(([k]) => k);
}

// Date (YYYY-MM-DD) of the next Saturday refresh, in Melbourne: the first Saturday after the last update,
// or the coming one if that has already passed.
export function nextUpdate(updatedUtc, now = new Date()) {
  const day = d => Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d));
  const sat = t => t + ((6 - new Date(t).getUTCDay() + 7) % 7) * 86400000;
  const today = day(now);
  const last = updatedUtc ? day(new Date(updatedUtc.endsWith('Z') ? updatedUtc : updatedUtc + 'Z')) : today;
  let next = sat(last + 86400000);
  if (next < today) next = sat(today);
  return new Date(next).toISOString().slice(0, 10);
}

// Falls in context: does this fund's history reach back to the 2020 COVID fall?
export function historyNote({ first_date, history_years }) {
  if (first_date && first_date.slice(0, 7) <= '2020-02') return `${history_years.toFixed(0)} years of history, which includes the 2020 COVID fall.`;
  return `Only ${history_years.toFixed(1)} years of history: it may not include a major crash.`;
}

// Deepest fall in the fund's history (0 = none of 10% or more; null = not calculated yet).
export const largestFall = m => (m && m.falls ? (m.falls.length ? m.falls[0].depth : 0) : null);
