import { lineChart, alignSeries } from './charts.js';
import { priceBadge, fmtPct, esc } from './ui.js';
import { nextUpdate } from './core.js';

const nice = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-AU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

const GROUPS = { core: 'Core (broad market)', tech: 'Technology & AI', healthcare: 'Healthcare', infrastructure: 'Infrastructure', income: 'Income shares', resources: 'Resources', reference: 'Single stocks (reference)' };

export function render(el, ctx) {
  const { metrics, etfs } = ctx;
  const live = etfs.filter(e => metrics[e.ticker]);
  const funds = live.filter(e => e.category !== 'reference');
  const u = ctx.meta && ctx.meta.updated_utc;
  const last = u ? new Date(u + 'Z').toLocaleDateString('en-AU', { timeZone: 'Australia/Melbourne', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : 'not yet';
  el.innerHTML = `
  <div class="takeaway">Last updated ${esc(last)}. Next update ${esc(nice(nextUpdate(u)))}. Built for a 10 to 20 year plan; weekly moves are noise.</div>
  <div class="card"><h2>Returns, including reinvested payouts</h2><div class="tablewrap"><table class="tw">
    <tr><th>Fund</th><th>5 years (a year)</th><th>3 years (a year)</th><th>1 year</th><th>Last 7 days</th><th>Price source</th></tr>
    ${funds.map(e => { const m = metrics[e.ticker]; return `<tr><td><b>${esc(e.ticker)}</b></td><td>${fmtPct(m.cagr_5y)}</td><td>${fmtPct(m.cagr_3y)}</td><td>${fmtPct(m.cagr_1y)}</td><td>${fmtPct(m.ret_7d)}</td><td>${priceBadge(ctx.trust, e.ticker)}</td></tr>`; }).join('')}
    </table></div><div class="sub">Total return (price plus reinvested payouts), the same basis as Falls in context. "–" means the fund is not old enough. Last 7 days is measured to the latest price.</div></div>
  <div class="card"><h2>Growth of $100 over 3 years</h2>
    <label for="grp">Show</label><select id="grp">${Object.entries(GROUPS).filter(([k]) => live.some(e => e.category === k)).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
    <div class="chart"><canvas id="c1" role="img" aria-label="Growth of 100 dollars over 3 years"></canvas></div>
    <div class="sub" id="cap1"></div>
    <details class="more"><summary>More</summary>Prices include reinvested distributions. Weekly points. Past performance does not guarantee future results.</details></div>`;
  const grp = el.querySelector('#grp');
  const draw = () => {
    const sel = live.filter(e => e.category === grp.value);
    const { series } = alignSeries(sel.map(e => ({ label: e.ticker, dates: ctx.prices[e.ticker].d, prices: ctx.prices[e.ticker].p })));
    lineChart(el.querySelector('#c1'), series, 'Value of $100 invested (each fund starts at 100 on its first date)');
    el.querySelector('#cap1').innerHTML = 'Price sources: ' + sel.map(e => `${esc(e.ticker)} ${priceBadge(ctx.trust, e.ticker)}`).join(' ');
  };
  grp.onchange = draw; draw();
}
