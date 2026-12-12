import { groupedBar } from './charts.js';
import { afterTaxOutcome, superOutcome, taxIfSoldToday } from './tax.js';
import { getHoldings, SPLIT_NOTE, CGT_CHANGE } from './holdings.js';
import { esc, trustBadge } from './ui.js';

const money = v => '$' + Math.round(v).toLocaleString('en-AU');
const RATES = [0.08, 0.09, 0.10];

export function render(el, ctx) {
  const rules = ctx.tax, funds = ctx.etfs.filter(e => e.category !== 'reference');
  const s = ctx.store, v0 = s.get('tax:in', { t: 'A200', amt: 20000, yrs: 10, inc: 100000, ret: 30000, y: null, f: null, sup: false });
  el.innerHTML = `
  <div class="takeaway" id="tk"></div>
  <div class="card"><div class="row">
    <div><label for="tf">Fund</label><select id="tf">${funds.map(e => `<option value="${esc(e.ticker)}">${esc(e.ticker)}</option>`).join('')}</select></div>
    <div><label for="ta">Amount ($)</label><input id="ta" type="number" min="0" step="1000" value="${v0.amt}"></div>
    <div><label for="ty">Years held</label><input id="ty" type="number" min="1" max="60" value="${v0.yrs}"></div></div>
    <div class="row">
    <div><label for="ti">Your other taxable income now ($/yr)</label><input id="ti" type="number" min="0" step="5000" value="${v0.inc}"></div>
    <div><label for="tr">Income in the year you sell ($)</label><input id="tr" type="number" min="0" step="5000" value="${v0.ret}"></div>
    <div><label for="tdy">Yearly distribution (%) <span class="sub">last 12 months</span></label><input id="tdy" type="number" min="0" step="0.1"></div>
    <div><label for="tfr">Franked (%) <span class="sub">see Dividends tab</span></label><input id="tfr" type="number" min="0" max="100" step="5"></div></div>
    <label class="sub toggle"><input type="checkbox" id="tis"${v0.sup ? ' checked' : ''}> I receive an income support payment in the year I sell (no 30% minimum tax)</label>
    <div class="sub" id="msg" role="alert"></div></div>
  <div class="card"><label class="sub toggle"><input type="checkbox" id="mine"> Use my parcels: estimate tax if I sold everything today</label><div id="mineout"></div></div>
  <div class="card"><h2>What you keep after tax</h2><div class="chart"><canvas id="c" role="img" aria-label="Value before and after tax"></canvas></div>
    <div class="sub">Source: ATO tax rates ${esc(rules.year)} ${trustBadge(ctx.trust._ato)}</div></div>
  <div class="card"><h2>In numbers</h2><div class="tablewrap"><table id="tb"></table></div>
    <ul class="tight sub"><li>Selling in a low-income year (e.g. early retirement) can cut capital gains tax.</li>
    <li>A bank's 6% interest is fully taxed every year, so it is worth less than 6% after tax.</li></ul>
    <p class="sub" id="law"><b>Capital gains law:</b> ${esc(rules.cgt_reform.summary)} ${esc(rules.cgt_reform.pending)} <a href="${esc(rules.cgt_reform.source)}" target="_blank" rel="noopener noreferrer">ATO page</a> · <a href="${esc(rules.cgt_reform.act)}" target="_blank" rel="noopener noreferrer">the Act</a></p>
    <div class="sub" id="work"></div>
    <details class="more"><summary>What the capital gains figures leave out</summary><ul class="tight">
      <li>One purchase at the start and one sale at the end. No brokerage.</li>
      <li>The same return, payout and franked share every year.</li>
      <li>The worked example uses one purchase; tick "Use my parcels" for your own.</li>
      <li>2026-27 tax brackets for every future year. No offsets, deductions or Medicare surcharge; single-person Medicare thresholds.</li>
      <li>No capital losses, and the fund's own cost base adjustments are ignored.</li>
      <li>The 45-day franking credit rule is ignored.</li>
      <li>"Old 50% discount" column, for comparison only: applies the discount to the whole gain, including recent reinvestments. In law, a sale after 30 June 2027 keeps it only for gains up to that date.</li>
      <li>New rule: assumes all of the gain accrues after 1 July 2027, so no discounted part is split off.</li>
      <li>Inflation is a flat ${(rules.cpi_default * 100).toFixed(1)}% a year, applied yearly (the ATO uses published quarterly figures). Payouts are treated as reinvested at each year end.</li>
      <li>30% minimum: compared with income tax only; the Medicare levy is charged on top (awaiting ATO guidance). The income support exemption is all or nothing.</li></ul></details>
    <details class="more"><summary>What the super figures leave out</summary><ul class="tight">
      <li>Money from your savings only, so no tax going in.</li>
      <li>15% tax on the whole return every year, including gains not yet sold.</li>
      <li>No franking credits or capital gains discount inside super.</li>
      <li>No fees or insurance, and the same return as outside super.</li>
      <li>Contribution caps, transfer balance limits and extra taxes on large balances are ignored.</li>
      <li>All tax-free once drawn after 60. It does not check your age at the end of the years held.</li></ul></details>
    <details class="more"><summary>More</summary>
      <ul class="tight"><li><b>50% discount (sales up to 30 June 2027):</b> half the gain is taxed if held 12+ months.</li>
      <li><b>From 1 July 2027:</b> ${esc(rules.cgt_reform.status)}. Shown assuming ${(rules.cpi_default * 100).toFixed(1)}% inflation.</li>
      <li><b>Super:</b> shown for money from your savings: no tax going in, 15% tax on earnings while saving, tax-free once drawn after 60. Money is locked until then. Salary-sacrificing pre-tax pay is taxed 15% going in, which can beat your normal rate; contribution limits apply, so ask an accountant.</li>
      <li>Distributions are taxed each year at your rate, with franking credits applied. Medicare levy included. Simplified: no offsets, deductions or Medicare surcharge.</li>
      <li>Rates checked ${esc(rules.checked)} against ato.gov.au. Confirm with an accountant before selling.</li></ul></details></div>`;
  const q = id => el.querySelector('#' + id);
  q('tf').value = funds.some(e => e.ticker === v0.t) ? v0.t : funds[0].ticker;
  // Defaults come from the fund's real last-12-month distributions (Dividends tab); franking is the issuer figure or an estimate.
  const setDefaults = () => { const d = ctx.dividends[q('tf').value]; q('tdy').value = d && d.ttm_yield !== null ? +(d.ttm_yield * 100).toFixed(1) : 0; q('tfr').value = d && d.franking.value ? +(d.franking.value * 100).toFixed(0) : 0; };
  if (v0.y === null || q('tf').value !== v0.t) setDefaults(); else { q('tdy').value = v0.y; q('tfr').value = v0.f; }
  const drawMine = () => {
    const out = q('mineout');
    if (!q('mine').checked) { out.innerHTML = ''; return; }
    const parcels = getHoldings(s).parcels;
    if (!parcels.length) { out.innerHTML = '<div class="sub">No parcels yet: add your buys on the My holdings tab.</div>'; return; }
    const prices = Object.fromEntries(ctx.allEtfs.filter(e => ctx.metrics[e.ticker]).map(e => [e.ticker, ctx.metrics[e.ticker].last_close]));
    const june2027 = Object.fromEntries(Object.entries(ctx.june2027 || {}).map(([k, v]) => [k, v.close]));
    const today = new Date().toLocaleDateString('en-CA');
    const r = taxIfSoldToday(parcels, { prices, june2027, today, otherIncome: +q('tr').value || 0, incomeSupport: q('tis').checked }, rules);
    out.innerHTML = (r.unknown ? '<div class="mid">The split at 30 June 2027 is not yet known, so no estimate.</div>'
      : `<div class="tablewrap"><table><tr><td>Gain or loss at the latest price</td><td>${money(r.gain)}</td></tr><tr><td>Estimated tax on sale</td><td><b>${money(r.tax)}</b></td></tr></table></div>`)
      + `<div class="sub">Uses "Income in the year you sell" above. ${r.skipped ? `${r.skipped} unfinished parcel(s) left out. ` : ''}Ignores sale brokerage, carried-forward losses and the cost base adjustments on your fund tax statements. Confirm with an accountant.</div>`
      + (parcels.some(p => p.date < CGT_CHANGE) ? `<div class="sub"><b>1 July 2027:</b> ${SPLIT_NOTE}</div>` : '');
  };
  q('mine').onchange = drawMine;
  const draw = () => {
    drawMine();
    const inp = { t: q('tf').value, amt: +q('ta').value, yrs: +q('ty').value, inc: +q('ti').value, ret: +q('tr').value, y: +q('tdy').value, f: +q('tfr').value, sup: q('tis').checked };
    s.set('tax:in', inp); q('msg').textContent = '';
    try {
      const base = r => ({ principal: inp.amt, annualReturn: r, years: inp.yrs, yieldPct: inp.y / 100, frankingPct: inp.f / 100, otherIncome: inp.inc, saleIncome: inp.ret, incomeSupport: inp.sup });
      const rows = RATES.map(r => ({ r, cur: afterTaxOutcome(base(r), rules), idx: afterTaxOutcome({ ...base(r), cgtRule: 'indexed' }, rules), sup: superOutcome({ principal: inp.amt, annualReturn: r, years: inp.yrs }, rules) }));
      const nr = afterTaxOutcome({ principal: inp.amt, annualReturn: 0.06, years: inp.yrs, yieldPct: 0.06, frankingPct: 0, otherIncome: inp.inc, saleIncome: inp.inc }, rules);
      const labels = RATES.map(r => `${r * 100}% a year`);
      groupedBar(q('c'), labels, [
        { label: '6% savings (after tax)', data: rows.map(() => Math.round(nr.net)), color: '#b3261e' },
        { label: 'Before tax', data: rows.map(x => Math.round(x.cur.gross)), color: '#5b6675' },
        { label: 'After tax (law from 1 Jul 2027)', data: rows.map(x => Math.round(x.idx.net)), color: '#2f6fb5' },
        { label: 'Old 50% discount, for comparison', data: rows.map(x => Math.round(x.cur.net)), color: '#c27c0e' },
        { label: 'In super, from savings (after 60)', data: rows.map(x => Math.round(x.sup.net)), color: '#8a4fa8' }], { title: 'Value after ' + inp.yrs + ' years ($)', fmt: v => '$' + Math.round(v / 1000) + 'k' });
      const m = rows[1];
      q('tk').textContent = `${money(inp.amt)} at 9% for ${inp.yrs} years: ${money(m.cur.gross)} before tax, about ${money(m.idx.net)} in your pocket after tax under the law from 1 July 2027. These returns are not guaranteed (see the Risk tab). 6% savings leaves ${money(nr.net)} after tax.`;
      q('tb').innerHTML = '<tr><th>Return</th><th>Before tax</th><th>Tax while holding</th><th>Tax on sale</th><th>You keep</th><th>Old 50% discount</th><th>In super</th></tr>'
        + rows.map(x => `<tr><td>${x.r * 100}%</td><td>${money(x.cur.gross)}</td><td>${money(x.cur.tax_on_distributions)}</td><td>${money(x.idx.cgt)}</td><td><b>${money(x.idx.net)}</b></td><td>${money(x.cur.net)}</td><td>${money(x.sup.net)}</td></tr>`).join('')
        + `<tr><td>6% savings</td><td>${money(nr.gross)}</td><td>${money(nr.tax_on_distributions)}</td><td>–</td><td><b>${money(nr.net)}</b></td><td>–</td><td>–</td></tr>`;
      const x = m.idx;
      q('work').innerHTML = `<b>New rule at 9%:</b> value at sale ${money(x.value)} · cost base ${money(x.cost)} · indexed cost base ${money(x.indexed_cost)} · real gain ${money(x.real_gain)} · tax ${money(x.cgt_marginal)} at your rate + ${money(x.cgt_min_topup)} to reach the 30% minimum = <b>${money(x.cgt)}</b>`;
    } catch (e) { q('msg').textContent = e.message; q('tk').textContent = 'Fix the highlighted input to see results.'; }
  };
  q('tf').onchange = () => { setDefaults(); draw(); };
  ['ta', 'ty', 'ti', 'tr', 'tdy', 'tfr', 'tis'].forEach(id => q(id).oninput = draw); draw();
}
