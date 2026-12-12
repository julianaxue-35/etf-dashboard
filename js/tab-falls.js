import { priceBadge, fmtPct, esc } from './ui.js';
import { historyNote } from './core.js';

const when = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-AU', { timeZone: 'UTC', month: 'short', year: 'numeric' });
const months = (a, b) => Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / (30.44 * 86400000)));
const span = n => `${n} month${n === 1 ? '' : 's'}`;

// Education only: what has happened before, with no levels and no prompts to act.
export function render(el, ctx) {
  const funds = ctx.etfs.filter(e => ctx.metrics[e.ticker] && e.category !== 'reference');
  el.innerHTML = `
  <div class="takeaway">Large falls have happened before. This shows how big they were and how long recovery took. It is history, not a forecast.</div>
  <div class="sub">Each fund's three largest falls of 10% or more, using total return (reinvested payouts), from at most 10 years of daily prices. None of these figures covers the 2008 global financial crisis.</div>
  ${funds.map(e => {
    const m = ctx.metrics[e.ticker], f = m.falls;
    const body = !f ? '<div class="sub">Appears after the next weekly update.</div>'
      : !f.length ? '<div class="sub">No fall of 10% or more in this history.</div>'
      : `<div class="tablewrap"><table class="tw"><tr><th>Started</th><th>Lowest point</th><th>Fell</th><th>Recovery took</th></tr>${f.map(x => `<tr><td>${esc(when(x.peak))}</td><td>${esc(when(x.trough))}</td><td>${fmtPct(x.depth, 0)}</td><td>${x.recovered ? span(months(x.trough, x.recovered)) + ' (back by ' + esc(when(x.recovered)) + ')' : 'Not yet recovered'}</td></tr>`).join('')}</table></div>`;
    return `<div class="card"><h2>${esc(e.ticker)} – ${esc(e.name)}</h2><div class="sub">${esc(historyNote(m))}</div>${body}<div class="sub">Price source: ${priceBadge(ctx.trust, e.ticker)}</div></div>`;
  }).join('')}`;
}
