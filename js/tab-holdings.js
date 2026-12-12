// My holdings. Everything typed here is saved in this browser only (see holdings.js).
import { groupedBar } from './charts.js';
import { priceBadge, esc } from './ui.js';
import { targetFunds, planBuys, furthestBelow, holdingValues } from './portfolio.js';
import { portfolioSettings, buyTable } from './plan-portfolio.js';
import * as H from './holdings.js';

const money = v => (v < 0 ? '−$' : '$') + Math.abs(v).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString('en-CA');

export function render(el, ctx) {
  const s = ctx.store, h = H.getHoldings(s), now = today();
  const all = ctx.etfs.filter(e => ctx.metrics[e.ticker]), tickers = all.map(e => e.ticker);
  const prices = Object.fromEntries(all.map(e => [e.ticker, ctx.metrics[e.ticker].last_close]));
  const sum = H.summary(h, prices), empty = !h.parcels.length && !h.distributions.length;
  const set = portfolioSettings(s);
  const opts = sel => all.map(e => `<option value="${esc(e.ticker)}"${e.ticker === sel ? ' selected' : ''}>${esc(e.ticker)}</option>`).join('');
  const field = (id, label, type = 'number', value = '', extra = 'min="0" step="any" inputmode="decimal"') => `<div><label for="${id}">${label}</label><input id="${id}" type="${type}" value="${value}" ${extra}></div>`;

  el.innerHTML = `
  <div class="takeaway" id="htk"></div>
  <div class="sub">Your holdings stay in this browser only. Nothing is uploaded, and no names, HIN or account numbers are stored.</div>
  ${H.needsBackup(h) ? '<div class="card warnbox" role="alert"><b>Back up now:</b> you have changes that are not in a backup file.<br><button type="button" class="btn main" data-export>Export backup</button></div>' : ''}
  ${empty ? `<div class="card"><h2>Add your first buy</h2><ol class="tight">
      <li>Open your broker's trade confirmation.</li>
      <li>In "Add a buy" below, enter the date, fund, units, price per unit and brokerage.</li>
      <li>Press "Save buy", then export a backup.</li></ol>
      <div class="sub">Already set up on another device? Use "Import backup" at the bottom.</div></div>`
    : `<div class="card"><h2>What you hold against your targets</h2><div class="chart" style="height:220px"><canvas id="hc" role="img" aria-label="Current share against target share"></canvas></div>
      <div class="tablewrap"><table id="hv"></table></div><div class="sub" id="hvn"></div></div>
    <div class="card"><h2>Next monthly buy</h2><div id="hn"></div></div>
    <div class="card"><h2 id="hdh"></h2><div class="tablewrap"><table id="hd"></table></div></div>`}
  <div class="card"><h2 id="bh">Add a buy</h2>
    <div class="row">${field('bd', 'Date', 'date', now, `max="${now}"`)}<div><label for="bf">Fund</label><select id="bf">${opts('A200')}</select></div>${field('bu', 'Units')}</div>
    <div class="row">${field('bp', 'Price per unit ($)')}${field('bb', 'Brokerage ($)', 'number', esc(String(set.brokerage || 0)))}</div>
    <div class="sub bad" id="bm" role="alert"></div>
    <button type="button" class="btn main" id="bs">Save buy</button><button type="button" class="btn" id="bc" hidden>Cancel</button></div>
  <div class="card"><h2>Add a distribution</h2>
    <div class="row">${field('dd', 'Date paid', 'date', now, `max="${now}"`)}<div><label for="df">Fund</label><select id="df">${opts('A200')}</select></div>${field('dc', 'Cash amount ($)')}${field('dk', 'Franking credits ($)')}</div>
    <label class="sub toggle"><input type="checkbox" id="dr"> Reinvested (DRP)</label>
    <div class="row" id="drp" hidden>${field('du', 'Units issued')}${field('dp', 'Price per unit ($)')}</div>
    <div class="sub bad" id="dm" role="alert"></div>
    <button type="button" class="btn main" id="ds">Save distribution</button></div>
  ${h.parcels.length ? '<div class="card"><h2>Your parcels</h2><div class="tablewrap"><table id="pl" class="tw"></table></div><div class="sub">"12 months" is the first day a sale counts as held long enough, for the old discount and the new indexation.</div>' + (h.parcels.some(p => p.date < H.CGT_CHANGE) ? `<div class="sub"><b>1 July 2027:</b> ${H.SPLIT_NOTE}</div>` : '') + '</div>' : ''}
  ${h.distributions.length ? '<div class="card"><h2>Your distributions</h2><div class="tablewrap"><table id="dl"></table></div></div>' : ''}
  <div class="card"><h2>Backup</h2><div class="sub">One file with your buys, distributions, monthly amounts and brokerage. Keep it private, and use it to move between phone and laptop.</div>
    <button type="button" class="btn" data-export>Export backup</button><button type="button" class="btn" id="imp">Import backup</button><input type="file" id="file" accept=".json,application/json" hidden>
    <div id="preview" role="alert"></div></div>`;

  const q = id => el.querySelector('#' + id);
  const again = () => render(el, ctx);
  const save = (next, msg) => { if (H.saveHoldings(s, next)) again(); else q(msg).textContent = 'This browser would not save it (private window or storage full).'; };

  // ---- summary ----
  const funds = targetFunds(ctx.allEtfs).filter(e => prices[e.ticker]);
  const units = H.unitsByFund(h), held = holdingValues(funds, units, prices);
  q('htk').textContent = empty ? 'No holdings yet. Add your first buy below.'
    : `Worth ${money(sum.value)} at the latest prices; gain ${money(sum.gain)} on ${money(sum.cost)} paid${sum.incomplete ? ` (${sum.incomplete} parcel(s) need details and are left out of the gain)` : ''}.`;
  if (!empty) {
    groupedBar(q('hc'), funds.map(e => e.ticker), [{ label: 'You hold %', data: funds.map(e => held.total ? +(held.values[e.ticker] / held.total * 100).toFixed(1) : 0), color: '#0f5f4a' },
      { label: 'Target %', data: funds.map(e => e.target_pct), color: '#9bb8ad' }], { title: '% of portfolio', fmt: x => x + '%' });
    const rows = all.filter(e => e.target_pct || sum.funds[e.ticker]).sort((a, b) => (b.target_pct || 0) - (a.target_pct || 0));
    q('hv').innerHTML = '<tr><th>Fund</th><th>Units</th><th>Latest price</th><th>Value</th><th>Cost</th><th>Gain</th><th>Now</th><th>Target</th></tr>' + rows.map(e => {
      const f = sum.funds[e.ticker] || { units: 0, value: 0, cost: 0, gain: 0, incomplete: 0 };
      return `<tr><td><b>${esc(e.ticker)}</b>${f.incomplete ? ' ⚠' : ''}</td><td>${f.units}</td><td>${money(prices[e.ticker])} <span class="sub">${esc(ctx.metrics[e.ticker].last_date)}</span> ${priceBadge(ctx.trust, e.ticker)}</td><td>${money(f.value)}</td><td>${money(f.cost)}</td><td>${money(f.gain)}</td><td>${e.target_pct && held.total ? (held.values[e.ticker] / held.total * 100).toFixed(1) + '%' : '–'}</td><td>${e.target_pct ? e.target_pct + '%' : '–'}</td></tr>`;
    }).join('') + `<tr><td><b>Total</b></td><td></td><td></td><td><b>${money(sum.value)}</b></td><td><b>${money(sum.cost)}</b></td><td><b>${money(sum.gain)}</b></td><td></td><td></td></tr>`;
    q('hvn').textContent = 'Now and target shares cover your five portfolio funds. Gain is price change only: distributions are shown separately.';

    const amount = +set.monthly || 0, fee = Math.max(0, +set.brokerage || 0);
    const low = furthestBelow(amount, funds, held.values);
    let next = `<div><b>Most underweight: ${esc(low || '–')}.</b></div>`;
    if (amount) {
      const { split, single, remainder } = planBuys({ amount, funds, units, prices, brokerage: fee });
      next += single ? `<div class="sub">One buy, so you pay brokerage once:</div>${buyTable([single], units, single.leftover)}<details class="more"><summary>Or split it across funds</summary>${buyTable(split, units, remainder)}</details>`
        : `<div class="sub">This month's ${money(amount)}, split to move you toward your targets:</div>${buyTable(split, units, remainder)}`;
    } else next += '<div class="sub">Type your monthly amount on the Plan tab to see the split.</div>';
    q('hn').innerHTML = next;

    const y = H.yearTotals(h, now);
    q('hdh').textContent = `Dividends received, ${y.year}–${String(y.year + 1).slice(2)} financial year`;
    q('hd').innerHTML = `<tr><td>Cash, including reinvested</td><td><b>${money(y.cash)}</b></td></tr><tr><td>of which reinvested</td><td>${money(y.reinvested)}</td></tr><tr><td>Franking credits</td><td>${money(y.franking)}</td></tr>`;
  }

  // ---- lists ----
  if (q('pl')) {
    const june = ctx.june2027 || {};
    q('pl').innerHTML = '<tr><th>Bought</th><th>Fund</th><th>Units</th><th>Price</th><th>12 months</th><th>Tax rules</th><th></th></tr>' + [...h.parcels].sort((a, b) => a.date.localeCompare(b.date)).map(p => {
      const st = H.parcelStatus(p, { price: prices[p.fund], today: now, june2027: june[p.fund] && june[p.fund].close });
      return `<tr><td>${esc(p.date || '–')}${p.drp ? ' <span class="sub">DRP</span>' : ''}</td><td><b>${esc(p.fund)}</b></td><td>${p.units}</td><td>${p.price > 0 ? money(p.price) : '–'}</td>
        <td>${H.needsDetails(p) ? '<span class="mid">⚠ please complete</span>' : st.long ? `✔ passed ${esc(st.from)}` : `from ${esc(st.from)}`}</td><td class="sub">${esc(st.note)}</td>
        <td><button type="button" class="link" data-edit="${esc(p.id)}">${H.needsDetails(p) ? 'Complete' : 'Edit'}</button> <button type="button" class="link" data-del="${esc(p.id)}">Delete</button></td></tr>`;
    }).join('');
  }
  if (q('dl')) q('dl').innerHTML = '<tr><th>Paid</th><th>Fund</th><th>Cash</th><th>Franking</th><th>DRP</th><th></th></tr>' + [...h.distributions].sort((a, b) => b.date.localeCompare(a.date))
    .map(d => `<tr><td>${esc(d.date)}</td><td><b>${esc(d.fund)}</b></td><td>${money(d.cash)}</td><td>${money(d.franking)}</td><td>${d.drp ? 'Yes' : 'No'}</td><td><button type="button" class="link" data-deld="${esc(d.id)}">Delete</button></td></tr>`).join('');

  // ---- forms ----
  let editing = null;
  el.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
    editing = h.parcels.find(p => p.id === b.dataset.edit);
    q('bh').textContent = 'Edit this buy'; q('bc').hidden = false;
    q('bd').value = editing.date; q('bf').value = editing.fund; q('bu').value = editing.units; q('bp').value = editing.price ?? ''; q('bb').value = editing.brokerage;
    q('bh').scrollIntoView({ behavior: 'smooth' });
  });
  q('bc').onclick = again;
  q('bs').onclick = () => {
    const p = { ...(editing || {}), date: q('bd').value, fund: q('bf').value, units: +q('bu').value, price: +q('bp').value, brokerage: +q('bb').value || 0 };
    if (!p.date || p.date > now || !(p.units > 0) || !(p.price > 0) || p.brokerage < 0) { q('bm').textContent = 'Enter a date (not in the future), units and price above 0, and brokerage of 0 or more.'; return; }
    save(H.putParcel(h, p), 'bm');
  };
  q('dr').onchange = () => { q('drp').hidden = !q('dr').checked; };
  q('ds').onclick = () => {
    const d = { date: q('dd').value, fund: q('df').value, cash: +q('dc').value, franking: +q('dk').value || 0, drp: q('dr').checked };
    if (!d.date || d.date > now || !(d.cash > 0) || d.franking < 0) { q('dm').textContent = 'Enter the date paid and a cash amount above 0.'; return; }
    try { save(H.addDistribution(h, d, { units: +q('du').value, price: +q('dp').value }), 'dm'); } catch (e) { q('dm').textContent = e.message; }
  };
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { if (confirm('Delete this parcel?')) save(H.removeParcel(h, b.dataset.del), 'bm'); });
  el.querySelectorAll('[data-deld]').forEach(b => b.onclick = () => { if (confirm('Delete this distribution (and its reinvested parcel, if any)?')) save(H.removeDistribution(h, b.dataset.deld), 'dm'); });

  // ---- backup ----
  el.querySelectorAll('[data-export]').forEach(b => b.onclick = () => {
    const file = H.makeBackup(h, portfolioSettings(s));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' }));
    a.download = `etf-holdings-backup-${now}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    H.markExported(s); again();
  });
  q('imp').onclick = () => q('file').click();
  q('file').onchange = async () => {
    const f = q('file').files[0];
    if (!f) return;
    const box = q('preview');
    let back;
    try { back = H.parseBackup(await f.text(), tickers); } catch (e) { box.innerHTML = `<div class="bad">${esc(e.message)}</div>`; q('file').value = ''; return; }
    const d = H.diffBackup(h, portfolioSettings(s), back);
    const names = { first: 'First month amount', monthly: 'Monthly amount', brokerage: 'Brokerage' };
    box.innerHTML = `<div class="card warnbox"><b>Importing replaces what is on this device.</b><div class="sub">File saved ${esc(back.exported.slice(0, 10) || 'on an unknown date')}.</div>
      <ul class="tight"><li>Entries: ${d.added} added, ${d.removed} removed, ${d.changed} changed.</li>
      ${d.units.map(u => `<li>${esc(u.fund)}: ${u.from} → ${u.to} units</li>`).join('')}
      ${d.settings.map(x => `<li>${names[x.key]}: ${esc(x.from || 'blank')} → ${esc(x.to)}</li>`).join('')}</ul>
      <button type="button" class="btn main" id="yes">Replace my holdings</button><button type="button" class="btn" id="no">Cancel</button></div>`;
    q('no').onclick = again;
    q('yes').onclick = () => {
      const stamp = new Date().toISOString();
      if (!H.saveHoldings(s, back.holdings, stamp)) { box.textContent = 'This browser would not save it.'; return; }
      H.markExported(s, stamp);                                  // it matches the file, so no backup is needed
      s.set('portfolio:in', { ...portfolioSettings(s), ...back.settings });
      again();
    };
  };
}
