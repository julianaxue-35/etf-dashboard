import { barChart } from './charts.js';
import { fundSignal, prosCons } from './signal.js';
import { trustBadge, fmtPct, esc } from './ui.js';
import { pick, TYPE_NAMES, roleLabel } from './core.js';
import { watchFunds } from './portfolio.js';

const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const ICON = { Keep: '✔', Watch: '●', Review: '▲', Unknown: '?' };

export function render(el, ctx, showOther = false) {
  const etfs = showOther ? ctx.allEtfs : ctx.etfs;
  const funds = etfs.filter(e => ctx.metrics[e.ticker]);
  const sig = {};
  for (const e of funds) sig[e.ticker] = fundSignal({ metrics: ctx.metrics[e.ticker], trustPrice: ctx.trust[e.ticker] && ctx.trust[e.ticker].price }, ctx.rules);
  const watch = watchFunds(funds), main = funds.filter(e => e.role !== 'watchlist');
  const count = l => main.filter(e => sig[e.ticker].level === l).length;
  const cls = l => ({ Keep: 'good', Watch: 'mid', Review: 'bad' }[l] || '');
  const colour = l => ({ Keep: css('--good'), Watch: css('--mid'), Review: css('--bad') }[l] || css('--muted'));
  const sorted = main.filter(e => ctx.metrics[e.ticker].cagr_3y !== null).sort((a, b) => ctx.metrics[b.ticker].cagr_3y - ctx.metrics[a.ticker].cagr_3y);
  const young = main.filter(e => ctx.metrics[e.ticker].cagr_3y === null).map(e => e.ticker);
  const v0 = ctx.store.get('funds:t', 'A200');
  el.innerHTML = `
  <div class="takeaway">${count('Keep')} ${showOther ? 'of these funds' : 'of your portfolio funds'} look fine to keep, ${count('Watch')} to watch, ${count('Review')} to review${count('Unknown') ? `, ${count('Unknown')} without enough data` : ''}. These are rules-based flags for a long-term investor, not advice to buy or sell.</div>
  <div class="card"><h2>3-year return (a year), coloured by signal</h2>
    <div class="chart" style="height:${Math.max(260, sorted.length * 24)}px"><canvas id="c1" role="img" aria-label="3-year return by fund, coloured by signal"></canvas></div>
    <div class="sub"><span class="good">✔ Keep</span> · <span class="mid">● Watch</span> · <span class="bad">▲ Review</span> (symbol and colour)${young.length ? ` · Not shown, under 3 years old: ${esc(young.join(', '))}` : ''}</div>
    <details class="more"><summary>How the signal works</summary><ul class="tight">
      <li><b>Review</b> only if both hold: lost money over 3 years, and down ${Math.round(-ctx.rules.review_drawdown * 100)}%+ from its peak.</li>
      <li><b>Watch</b> if any one of: lost money over 3 years; price data over ${ctx.rules.stale_days} days old; price disagreeing with a second source.</li>
      <li>Otherwise <b>Keep</b>. Short-term falls and headlines never raise a flag. Funds under 3 years old are checked for data problems only.</li>
      <li>Thresholds live in config/signal_rules.json. Past patterns do not predict the future.</li></ul></details></div>
  <div class="card"><h2>Your portfolio</h2><div class="tablewrap"><table id="tbl" class="tw"></table></div></div>
  <div class="card"><h2>Watchlist, not to buy</h2><div class="tablewrap"><table id="wl" class="tw"></table></div></div>
  <label class="sub toggle"><input type="checkbox" id="other"${showOther ? ' checked' : ''}> Show other funds</label>
  <div class="card"><label for="ff">Fund</label><select id="ff">${funds.map(e => `<option value="${esc(e.ticker)}">${esc(e.ticker)} – ${esc(e.name)}</option>`).join('')}</select></div>
  <div class="card"><h2 id="dh"></h2><div id="dsig"></div>
    <div class="grid"><div><h2>Why you might buy</h2><ul class="tight" id="pros"></ul></div><div><h2>Why you might not</h2><ul class="tight" id="cons"></ul></div></div></div>
  <div class="card"><h2>What it holds</h2><div id="hold"></div><div class="chart" id="hw"><canvas id="c2" role="img" aria-label="Top holdings"></canvas></div><div class="sub" id="hs"></div></div>`;
  const q = id => el.querySelector('#' + id);
  barChart(q('c1'), sorted.map(e => e.ticker), sorted.map(e => +(ctx.metrics[e.ticker].cagr_3y * 100).toFixed(1)), { title: '3-year return, % a year', fmt: v => v + '%', color: sorted.map(e => colour(sig[e.ticker].level)) });
  const mark = e => `<td class="${cls(sig[e.ticker].level)}"><b>${ICON[sig[e.ticker].level]} ${esc(sig[e.ticker].level)}</b></td>`;
  const listed = [...main].sort((a, b) => (b.target_pct || 0) - (a.target_pct || 0));
  q('tbl').innerHTML = '<tr><th>Fund</th><th>Role</th><th>Target</th><th>Signal</th><th>Main reason</th></tr>' + listed.map(e => `<tr><td><b>${esc(e.ticker)}</b></td><td>${esc(roleLabel(e))}</td><td>${e.target_pct ? e.target_pct + '%' : '–'}</td>${mark(e)}<td>${esc(sig[e.ticker].reasons[0] || '')}</td></tr>`).join('');
  q('wl').innerHTML = '<tr><th>Fund</th><th>Why not now</th></tr>' + watch.map(e => `<tr><td><b>${esc(e.ticker)}</b></td><td>${esc(e.watch_reason || '')}</td></tr>`).join('');
  q('ff').value = pick(v0, funds, 'A200');
  q('other').onchange = () => render(el, ctx, q('other').checked);
  const draw = () => {
    const t = q('ff').value, e = etfs.find(x => x.ticker === t), s = sig[t];
    ctx.store.set('funds:t', t);
    const pc = prosCons({ etf: e, metrics: ctx.metrics[t], dividends: ctx.dividends[t], holdings: ctx.holdings[t] }, ctx.rules);
    const watching = e.role === 'watchlist';
    q('dh').textContent = `${t}: ${watching ? 'Watchlist: not to buy' : s.level}`;
    q('dsig').innerHTML = `${watching ? `<div>${esc(e.watch_reason)}</div>` : `<div class="${cls(s.level)}"><b>${ICON[s.level]} ${esc(s.level)}</b> – ${esc(s.why)}</div>
      <ul class="tight">${s.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`}
      <div class="sub">Price source: ${trustBadge(ctx.trust[t] && ctx.trust[t].price)}</div>`;
    q('pros').innerHTML = pc.pros.map(x => `<li>${esc(x)}</li>`).join('') || '<li>Nothing stands out from the data.</li>';
    q('cons').innerHTML = pc.cons.map(x => `<li>${esc(x)}</li>`).join('') || '<li>Nothing stands out from the data.</li>';
    const h = ctx.holdings[t];
    q('hold').textContent = [`Type: ${TYPE_NAMES[e.category]}`, e.role && `Role: ${roleLabel(e)}`, e.target_pct && `Target ${e.target_pct}%`, e.watch_reason && `Watchlist: ${e.watch_reason}`, e.notes, e.hedged_note].filter(Boolean).join(' · ');
    if (h && h.top && h.top.length) {
      q('hw').hidden = false;
      barChart(q('c2'), h.top.map(x => x.name), h.top.map(x => +(x.pct * 100).toFixed(1)), { title: '% of fund', fmt: v => v + '%' });
      q('hs').innerHTML = (h.feeder ? `This fund holds one underlying fund (${esc(h.underlying)}), so the list shows that, not the companies inside. ` : h.incomplete ? 'This list is partial (fund of funds), so concentration is not scored. ' : `Top 10 = ${fmtPct(h.top10_pct, 0)} of the fund. `)
        + (h.top_sector ? `Biggest sector: ${esc(String(h.top_sector.name).replace(/_/g, ' '))} ${fmtPct(h.top_sector.pct, 0)}. ` : '') + (h.as_of ? `As at ${esc(h.as_of)}. ` : '') + 'Source: ' + trustBadge(h.trust);
    } else { q('hw').hidden = true; q('hs').textContent = e.category === 'reference' ? 'A single company, so it is all one holding.' : 'Holdings data not available.'; }
  };
  q('ff').onchange = draw; draw();
}
