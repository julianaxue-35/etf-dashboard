// "My portfolio" at the top of the Plan tab. Amounts and units stay in this browser.
import { groupedBar } from './charts.js';
import { priceBadge, esc } from './ui.js';
import { targetFunds, blendedFee, holdingValues, planBuys, smallFirstBuys, FIRST_PARCEL_MIN } from './portfolio.js';
import { getHoldings, setUnits } from './holdings.js';

const KEY = 'portfolio:in';
const money = v => '$' + v.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const settings = store => ({ first: '', monthly: '', brokerage: 0, ...(store.get(KEY, {}) || {}) });
export const brokerageSetting = store => Math.max(0, +settings(store).brokerage || 0);

export function portfolioCards(el, ctx, onChange = () => {}) {
  const funds = targetFunds(ctx.allEtfs).filter(e => ctx.metrics[e.ticker]);
  const prices = Object.fromEntries(funds.map(e => [e.ticker, ctx.metrics[e.ticker].last_close]));
  const s = ctx.store, v = settings(s), units = getHoldings(s).units, now = new Date();
  const july = now.getMonth() === 6;
  const num = (id, label, value, step) => `<div><label for="${id}">${label}</label><input id="${id}" type="number" min="0" step="${step}" inputmode="decimal" value="${value ?? ''}"></div>`;
  el.innerHTML = `
  <div class="takeaway" id="ptk"></div>
  <div class="card"><h2>My portfolio: target and what you hold</h2>
    <div class="chart" style="height:240px"><canvas id="pc" role="img" aria-label="Target share against current share for each fund"></canvas></div>
    <div class="row">${num('pfirst', 'First month ($)', v.first, 100)}${num('pmonth', 'Each month after ($)', v.monthly, 100)}${num('pfee', 'Brokerage per buy ($)', v.brokerage, 1)}</div>
    <div class="row">${funds.map(e => num('u-' + e.ticker, `${esc(e.ticker)} units held`, units[e.ticker], 1)).join('')}</div>
    <div class="tablewrap"><table id="pnow"></table></div>
    <div class="sub">What you type here is saved in this browser only.</div></div>
  <div class="card"><h2 id="ph"></h2><div id="pbuy"></div></div>
  <div class="card"><h2>Starting plan</h2><div class="tablewrap"><table id="pstart"></table></div>
    <ul class="tight">
      <li>Blended management fee: <b>${blendedFee(funds).toFixed(2)}% a year</b> on your target mix.</li>
      <li><b>${july ? 'It is July: yearly check due now.' : `Next yearly check: July ${now.getMonth() > 6 ? now.getFullYear() + 1 : now.getFullYear()}.`}</b> Rebalance with new money, not by selling.</li>
      ${funds.filter(e => e.cap_pct).map(e => `<li>${esc(e.ticker)}: never aim above ${e.cap_pct}%. New money skips it only while it is above ${e.skip_above_pct}%. Do not sell it down.</li>`).join('')}
    </ul></div>`;
  const q = id => el.querySelector('#' + id);

  const table = (buys, held, remainder) => {
    const small = new Set(smallFirstBuys(buys, held));
    const sum = k => buys.reduce((a, b) => a + b[k], 0);
    return `<div class="tablewrap"><table><tr><th>Fund</th><th>Put in</th><th>Whole units</th><th>Cost</th></tr>${buys.map(b => `<tr><td><b>${esc(b.ticker)}</b></td><td>${money(b.budget)}</td><td>${b.units}${small.has(b.ticker) ? ' ⚠' : ''}</td><td>${money(b.cost)}</td></tr>`).join('')}
      <tr><td><b>Total</b></td><td>${money(sum('budget'))}</td><td></td><td>${money(sum('cost'))}</td></tr></table></div><div>Left over: <b>${money(remainder)}</b></div>`
      + (sum('fee') ? `<div class="sub">Brokerage: ${money(sum('fee'))}.</div>` : '')
      + (small.size ? `<div class="sub mid" role="alert">⚠ First purchase under $${FIRST_PARCEL_MIN}: ${esc([...small].join(', '))}. ASX brokers usually require at least $${FIRST_PARCEL_MIN} the first time.</div>` : '');
  };

  const draw = () => {
    const first = +q('pfirst').value || 0, monthly = +q('pmonth').value || 0, fee = Math.max(0, +q('pfee').value || 0);
    const held = getHoldings(s).units;
    const { values, total } = holdingValues(funds, held, prices);
    const share = e => total ? values[e.ticker] / total * 100 : 0;
    groupedBar(q('pc'), funds.map(e => e.ticker), [{ label: 'Target %', data: funds.map(e => e.target_pct), color: '#9bb8ad' },
      ...(total ? [{ label: 'You hold %', data: funds.map(e => +share(e).toFixed(1)), color: '#0f5f4a' }] : [])], { title: '% of portfolio', fmt: x => x + '%' });
    q('pnow').innerHTML = '<tr><th>Fund</th><th>Target</th><th>Latest price</th><th>Value</th><th>You hold</th></tr>' + funds.map(e => `<tr><td><b>${esc(e.ticker)}</b></td><td>${e.target_pct}%</td><td>${money(prices[e.ticker])} <span class="sub">${esc(ctx.metrics[e.ticker].last_date)}</span> ${priceBadge(ctx.trust, e.ticker)}</td><td>${money(values[e.ticker])}</td><td>${total ? share(e).toFixed(1) + '%' : '–'}</td></tr>`).join('')
      + `<tr><td><b>Total</b></td><td>100%</td><td></td><td><b>${money(total)}</b></td><td></td></tr>`;

    const amount = total ? monthly : first;
    q('ph').textContent = total ? 'This month, buy' : 'Your first buy';
    if (!amount) {
      q('ptk').textContent = `Type your ${total ? 'monthly' : 'first month'} amount below to see what to buy.`;
      q('pbuy').innerHTML = '<div class="sub">Nothing to show yet.</div>';
    } else {
      const { split, single, remainder } = planBuys({ amount, funds, units: held, prices, brokerage: fee });
      if (single) {
        q('ptk').textContent = `This month: ${single.units} units of ${single.ticker} (${money(single.cost)}), the fund furthest below target.`;
        q('pbuy').innerHTML = `<div>One buy, so you pay brokerage once:</div>${table([single], held, single.leftover)}<details class="more"><summary>Or split it across funds</summary>${table(split, held, remainder)}</details>`;
      } else {
        const buys = split.filter(b => b.units > 0);
        q('ptk').textContent = `This month: ${buys.map(b => `${b.units} ${b.ticker}`).join(', ') || 'not enough for one unit'} (whole units).`;
        q('pbuy').innerHTML = `<div>${total ? 'Split to move you toward your targets:' : 'Split by target:'}</div>${table(split, held, remainder)}<div class="sub">Spare cash from rounding buys extra units for the funds furthest below target.</div>`;
      }
    }

    const cols = [['First month', first], ['Each month', monthly]].map(([label, amt]) => ({ label, ...planBuys({ amount: amt, funds, units: {}, prices }) }));
    q('pstart').innerHTML = `<tr><th>Fund</th><th>Target</th>${cols.map(c => `<th>${c.label}</th><th>Units</th>`).join('')}</tr>` + funds.map((e, i) => `<tr><td><b>${esc(e.ticker)}</b></td><td>${e.target_pct}%</td>${cols.map(c => `<td>${money(c.split[i].budget)}</td><td>${c.split[i].units}</td>`).join('')}</tr>`).join('')
      + `<tr><td><b>Left over</b></td><td></td>${cols.map(c => `<td></td><td>${money(c.remainder)}</td>`).join('')}</tr>`;
  };

  const save = () => { s.set(KEY, { first: q('pfirst').value, monthly: q('pmonth').value, brokerage: q('pfee').value }); draw(); onChange(); };
  ['pfirst', 'pmonth', 'pfee'].forEach(id => q(id).oninput = save);
  funds.forEach(e => q('u-' + e.ticker).oninput = ev => { setUnits(s, e.ticker, parseFloat(ev.target.value)); draw(); });
  draw();
}
