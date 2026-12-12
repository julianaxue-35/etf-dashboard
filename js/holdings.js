// The one holdings store, kept in this browser only under the key "holdings".
// Purchases are parcels; units held is their sum. Only the fields listed here are ever saved,
// so names, HIN or broker account numbers cannot get in.
export const HOLDINGS_KEY = 'holdings';
export const CGT_CHANGE = '2027-07-01';
export const SPLIT_NOTE = 'Uses market value at 30 June 2027 (the default). An apportionment method is also available; check with your accountant at sale time.';

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const num = v => (v === null || v === '' || v === undefined || !Number.isFinite(+v) ? null : +v);
const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d);
const safeId = id => (/^[\w-]{1,40}$/.test(id) ? id : uid());

const cleanParcel = p => ({ id: safeId(p.id), date: isDate(p.date) ? p.date : '', fund: String(p.fund), units: num(p.units) || 0, price: num(p.price),
  brokerage: num(p.brokerage) || 0, drp: !!p.drp, ...(p.distId ? { distId: safeId(p.distId) } : {}) });
const cleanDist = d => ({ id: safeId(d.id), date: isDate(d.date) ? d.date : '', fund: String(d.fund), cash: num(d.cash) || 0, franking: num(d.franking) || 0, drp: !!d.drp });

function clean(h) {
  return { v: 2, parcels: (h.parcels || []).map(cleanParcel), distributions: (h.distributions || []).map(cleanDist),
    ...(h.changed ? { changed: String(h.changed) } : {}), ...(h.exported ? { exported: String(h.exported) } : {}) };
}

export function getHoldings(store) {
  const raw = store.get(HOLDINGS_KEY, null) || {};
  // Units typed on the Plan tab before parcels existed: keep them, to be completed.
  const old = Object.entries(raw.units || {}).filter(([, u]) => u > 0)
    .map(([fund, units]) => ({ id: 'm-' + fund, date: '', fund, units, price: null }));
  return clean({ ...raw, parcels: [...(raw.parcels || []), ...old] });
}

// Returns false if the browser did not keep it (storage blocked or full).
export function saveHoldings(store, h, now = new Date().toISOString()) {
  const next = clean({ ...h, changed: now });
  store.set(HOLDINGS_KEY, next);
  return store.get(HOLDINGS_KEY, {}).changed === now;
}

export function markExported(store, now = new Date().toISOString()) {
  store.set(HOLDINGS_KEY, { ...getHoldings(store), exported: now });
}

export const needsBackup = h => !!h.changed && (!h.exported || h.exported < h.changed);
export const needsDetails = p => !p.date || !(p.price > 0);
export const parcelCost = p => p.units * p.price + (p.brokerage || 0);

export function unitsByFund(h) {
  const out = {};
  for (const p of h.parcels) out[p.fund] = Math.round(((out[p.fund] || 0) + p.units) * 1e6) / 1e6;
  return out;
}

export function addDistribution(h, d, issued = {}) {
  const dist = cleanDist({ ...d, id: uid() });
  const parcels = [...h.parcels];
  if (dist.drp) {
    if (!(issued.units > 0) || !(issued.price > 0)) throw new Error('For a reinvested payout, enter the units and price you were issued.');
    parcels.push(cleanParcel({ date: dist.date, fund: dist.fund, units: issued.units, price: issued.price, brokerage: 0, drp: true, distId: dist.id }));
  }
  return { ...h, parcels, distributions: [...h.distributions, dist] };
}

export const removeDistribution = (h, id) => ({ ...h, distributions: h.distributions.filter(d => d.id !== id), parcels: h.parcels.filter(p => p.distId !== id) });
export const putParcel = (h, p) => {
  const next = cleanParcel(p), i = h.parcels.findIndex(x => x.id === next.id);
  return { ...h, parcels: i < 0 ? [...h.parcels, next] : h.parcels.map((x, j) => (j === i ? next : x)) };
};
export const removeParcel = (h, id) => ({ ...h, parcels: h.parcels.filter(p => p.id !== id) });

// Value counts every unit; cost and gain only use parcels that have a date and price.
export function summary(h, prices) {
  const funds = {};
  let value = 0, cost = 0, gain = 0, incomplete = 0;
  for (const p of h.parcels) {
    const f = funds[p.fund] || (funds[p.fund] = { units: 0, value: 0, cost: 0, gain: 0, incomplete: 0 });
    const v = p.units * (prices[p.fund] || 0);
    f.units += p.units; f.value += v; value += v;
    if (needsDetails(p)) { f.incomplete++; incomplete++; continue; }
    const c = parcelCost(p);
    f.cost += c; f.gain += v - c; cost += c; gain += v - c;
  }
  return { funds, value, cost, gain, incomplete };
}

// Australian financial year, named by the calendar year it starts in.
export const financialYear = date => +date.slice(0, 4) - (date.slice(5, 7) < '07' ? 1 : 0);

export function yearTotals(h, today) {
  const year = financialYear(today), mine = h.distributions.filter(d => d.date && financialYear(d.date) === year);
  const sum = (list, k) => list.reduce((a, d) => a + d[k], 0);
  return { year, cash: sum(mine, 'cash'), franking: sum(mine, 'franking'), reinvested: sum(mine.filter(d => d.drp), 'cash') };
}

// First day a sale counts as held at least 12 months (the days of buying and selling do not count).
export function discountFrom(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y + 1, m - 1, d + 1)).toISOString().slice(0, 10);
}

export function parcelStatus(p, { price, today, june2027 }) {
  if (needsDetails(p)) return { era: null, long: false, from: null, split: null, note: 'Please complete the date and price.' };
  const from = discountFrom(p.date), era = p.date < CGT_CHANGE ? 'pre' : 'post';
  const split = era === 'pre' && june2027 && today >= CGT_CHANGE
    ? { pre: Math.round((p.units * june2027 - parcelCost(p)) * 100) / 100, post: Math.round((p.units * price - p.units * june2027) * 100) / 100 } : null;
  const money = v => (v < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-AU');
  const note = era === 'post' ? 'Bought after 1 July 2027: new rules only.'
    : split ? `Change to 30 June 2027: ${money(split.pre)} (old rules). Since: ${money(split.post)} (new rules).`
      : 'Gain to 30 June 2027: old discount; after: new rules. Dollar amounts: split not yet known.';
  return { era, long: today >= from, from, split, note };
}

// ---- Backup: one JSON file to move between devices ----
const SETTINGS = ['first', 'monthly', 'brokerage'];
const pickSettings = s => Object.fromEntries(SETTINGS.filter(k => s && s[k] !== undefined && s[k] !== '' && num(s[k]) !== null).map(k => [k, String(s[k])]));

export function makeBackup(h, settings, now = new Date().toISOString()) {
  const { parcels, distributions } = clean(h);
  return { app: 'etf-dashboard', kind: 'holdings-backup', v: 1, exported: now, holdings: { parcels, distributions }, settings: pickSettings(settings) };
}

export function parseBackup(text, funds) {
  let f;
  try { f = JSON.parse(text); } catch { f = null; }
  if (!f || f.kind !== 'holdings-backup' || !f.holdings || !Array.isArray(f.holdings.parcels) || !Array.isArray(f.holdings.distributions || [])) throw new Error('That is not a holdings backup file.');
  const holdings = clean({ parcels: f.holdings.parcels, distributions: f.holdings.distributions });
  for (const x of [...holdings.parcels, ...holdings.distributions]) if (!funds.includes(x.fund)) throw new Error('The file has an unknown fund.');
  if (holdings.parcels.some(p => !(p.units > 0))) throw new Error('The file has a parcel with no units.');
  return { exported: String(f.exported || ''), holdings: { parcels: holdings.parcels, distributions: holdings.distributions }, settings: pickSettings(f.settings) };
}

export function diffBackup(current, settings, backup) {
  const list = h => [...h.parcels, ...(h.distributions || [])];
  const a = new Map(list(current).map(x => [x.id, x])), b = new Map(list(backup.holdings).map(x => [x.id, x]));
  const same = (x, y) => JSON.stringify(x, Object.keys(x).sort()) === JSON.stringify(y, Object.keys(y).sort());
  const from = unitsByFund(current), to = unitsByFund(backup.holdings);
  return {
    added: [...b.keys()].filter(k => !a.has(k)).length,
    removed: [...a.keys()].filter(k => !b.has(k)).length,
    changed: [...b.keys()].filter(k => a.has(k) && !same(a.get(k), b.get(k))).length,
    units: [...new Set([...Object.keys(from), ...Object.keys(to)])].map(fund => ({ fund, from: from[fund] || 0, to: to[fund] || 0 })),
    settings: SETTINGS.filter(k => backup.settings[k] !== undefined && String(settings[k] ?? '') !== backup.settings[k]).map(k => ({ key: k, from: String(settings[k] ?? ''), to: backup.settings[k] })),
  };
}
