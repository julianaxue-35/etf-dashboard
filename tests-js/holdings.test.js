import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as H from '../js/holdings.js';
import { taxIfSoldToday, incomeTax } from '../js/tax.js';
import { makeStore } from '../js/core.js';

const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const rules = JSON.parse(read('config/tax.json'));
const close = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`);
const memory = (init = {}) => { const m = new Map(Object.entries(init)); return makeStore({ getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }); };
const parcel = (o = {}) => ({ id: 'p1', date: '2026-03-02', fund: 'A200', units: 10, price: 100, brokerage: 5, drp: false, ...o });
const FUNDS = ['A200', 'BGBL', 'VHY'];

test('units typed before become one parcel per fund, to be completed, only once', () => {
  const s = memory({ holdings: JSON.stringify({ v: 1, units: { A200: 7, VHY: 3 } }) });
  const h = H.getHoldings(s);
  assert.deepEqual(h.parcels.map(p => [p.fund, p.units, p.date, p.price, H.needsDetails(p)]), [['A200', 7, '', null, true], ['VHY', 3, '', null, true]]);
  H.saveHoldings(s, h, '2026-12-12T00:00:00Z');
  assert.equal(H.getHoldings(s).parcels.length, 2);
  assert.equal(s.get('holdings').units, undefined);
});

test('units held is the sum of parcels', () => {
  assert.deepEqual(H.unitsByFund({ parcels: [parcel(), parcel({ id: 'p2', units: 2 }), parcel({ id: 'p3', fund: 'VHY', units: 4 })] }), { A200: 12, VHY: 4 });
});

test('only listed fields are ever stored: no names, HIN or account numbers', () => {
  const s = memory();
  H.saveHoldings(s, { parcels: [{ ...parcel(), name: 'x', hin: 'X001', account: '12' }], distributions: [{ id: 'd1', date: '2026-10-01', fund: 'A200', cash: 5, franking: 1, drp: false, note: 'n' }], owner: 'x' });
  const raw = JSON.stringify(s.get('holdings'));
  assert.doesNotMatch(raw, /name|hin|account|owner|note/);
});

test('value, cost and gain per fund and in total; unfinished parcels are left out of the gain', () => {
  const h = { parcels: [parcel(), parcel({ id: 'p2', date: '', price: null, units: 1 }), parcel({ id: 'p3', fund: 'VHY', units: 4, price: 50, brokerage: 0 })] };
  const s = H.summary(h, { A200: 120, VHY: 40 });
  assert.deepEqual(s.funds.A200, { units: 11, value: 1320, cost: 1005, gain: 195, incomplete: 1 });
  assert.deepEqual(s.funds.VHY, { units: 4, value: 160, cost: 200, gain: -40, incomplete: 0 });
  assert.deepEqual([s.value, s.cost, s.gain, s.incomplete], [1480, 1205, 155, 1]);
});

test('dividends this financial year run from 1 July', () => {
  assert.equal(H.financialYear('2026-06-30'), 2025);
  assert.equal(H.financialYear('2026-07-01'), 2026);
  const d = (date, cash, franking, drp) => ({ date, cash, franking, drp });
  assert.deepEqual(H.yearTotals({ distributions: [d('2026-06-30', 100, 10, false), d('2026-07-16', 20, 8, false), d('2026-10-18', 30, 12, true)] }, '2026-12-12'),
    { year: 2026, cash: 50, franking: 20, reinvested: 30 });
});

test('a reinvested distribution makes its own parcel, and goes when it is deleted', () => {
  const h = H.addDistribution({ parcels: [], distributions: [] }, { date: '2026-10-16', fund: 'A200', cash: 30, franking: 12, drp: true }, { units: 2, price: 14 });
  assert.deepEqual(h.parcels.map(p => [p.units, p.price, p.brokerage, p.drp, p.distId === h.distributions[0].id]), [[2, 14, 0, true, true]]);
  const gone = H.removeDistribution(h, h.distributions[0].id);
  assert.deepEqual([gone.parcels.length, gone.distributions.length], [0, 0]);
  assert.throws(() => H.addDistribution({ parcels: [], distributions: [] }, { date: '2026-10-16', fund: 'A200', cash: 30, franking: 0, drp: true }, {}), /units and price/i);
});

test('the 12-month date is the day after the anniversary', () => {
  assert.equal(H.discountFrom('2026-12-12'), '2027-12-13');
  assert.equal(H.discountFrom('2026-12-31'), '2028-01-01');
});

test('tax status: before or after 1 July 2027, and the split only once the 30 June price is known', () => {
  const before = H.parcelStatus(parcel(), { price: 130, today: '2026-12-12' });
  assert.deepEqual([before.era, before.long, before.split], ['pre', false, null]);
  assert.match(before.note, /split not yet known/);
  const known = H.parcelStatus(parcel(), { price: 130, today: '2027-09-01', june2027: 120 });
  assert.deepEqual(known.split, { pre: 195, post: 100 });
  const after = H.parcelStatus(parcel({ date: '2027-07-01' }), { price: 130, today: '2027-09-01' });
  assert.deepEqual([after.era, after.split], ['post', null]);
  assert.match(after.note, /new rules/);
});

const sold = (parcels, today, june) => taxIfSoldToday(parcels, { prices: { A200: 200 }, june2027: june ? { A200: june } : {}, today, otherIncome: 90000 }, rules);
const extra = x => incomeTax(90000 + x, rules) - incomeTax(90000, rules);

test('selling before 1 July 2027: half the gain if held over 12 months, all of it if not', () => {
  const old = sold([parcel({ date: '2025-01-06', brokerage: 0 })], '2026-12-12');
  close(old.gain, 1000); close(old.tax, extra(500));
  close(sold([parcel({ brokerage: 0 })], '2026-12-12').tax, extra(1000));
});

test('selling after 1 July 2027 splits at the 30 June price; only the later part has the 30% minimum', () => {
  const r = sold([parcel({ date: '2025-01-06', brokerage: 0 })], '2028-07-01', 150);
  // deferred gain 500 at a 50% discount, later gain 2000 - 1500 x 1.025 = 462.5
  close(r.pre, 500); close(r.post, 462.5, 1);
  assert.ok(r.tax >= extra(250 + r.post) - 0.01 && r.tax >= 0.3 * r.post);
  assert.equal(sold([parcel({ date: '2025-01-06' })], '2028-07-01').unknown, true);
});

test('held under 12 months after the change: no indexation', () => {
  const r = sold([parcel({ date: '2027-08-02', brokerage: 0 })], '2028-03-01');
  close(r.post, 1000);
});

test('unfinished parcels are excluded from the estimate and counted', () => {
  const r = sold([parcel({ date: '', price: null })], '2026-12-12');
  assert.deepEqual([r.tax, r.skipped], [0, 1]);
});

test('backup round trip carries holdings and the monthly settings, and nothing else', () => {
  const h = { parcels: [parcel()], distributions: [] };
  const file = H.makeBackup(h, { first: '900', monthly: '300', brokerage: '0' }, '2026-12-12T01:00:00Z');
  const back = H.parseBackup(JSON.stringify({ ...file, extra: 1, holdings: { ...file.holdings, hin: 'X' } }), FUNDS);
  assert.deepEqual(back.holdings.parcels, h.parcels);
  assert.deepEqual(back.settings, { first: '900', monthly: '300', brokerage: '0' });
  assert.equal(back.holdings.hin, undefined);
});

test('a bad backup file is refused', () => {
  assert.throws(() => H.parseBackup('nope', FUNDS), /not a holdings backup/i);
  assert.throws(() => H.parseBackup('{"a":1}', FUNDS), /not a holdings backup/i);
  const file = H.makeBackup({ parcels: [parcel({ fund: '<img>' })] }, {}, '2026-12-12');
  assert.throws(() => H.parseBackup(JSON.stringify(file), FUNDS), /unknown fund/i);
});

test('the import preview says what will change', () => {
  const now = { parcels: [parcel(), parcel({ id: 'p2', fund: 'VHY', units: 1 })], distributions: [] };
  const next = { parcels: [parcel({ units: 12 }), parcel({ id: 'p3', fund: 'BGBL', units: 3 })], distributions: [] };
  const d = H.diffBackup(now, {}, { holdings: next, settings: { monthly: '300' } });
  assert.deepEqual([d.added, d.removed, d.changed], [1, 1, 1]);
  assert.deepEqual(d.units, [{ fund: 'A200', from: 10, to: 12 }, { fund: 'VHY', from: 1, to: 0 }, { fund: 'BGBL', from: 0, to: 3 }]);
  assert.deepEqual(d.settings, [{ key: 'monthly', from: '', to: '300' }]);
});

test('a backup is wanted after a change until it is exported', () => {
  assert.equal(H.needsBackup({}), false);
  assert.equal(H.needsBackup({ changed: '2026-12-12T02:00:00Z' }), true);
  assert.equal(H.needsBackup({ changed: '2026-12-12T02:00:00Z', exported: '2026-12-12T03:00:00Z' }), false);
});

test('holdings stay in the browser', () => {
  for (const f of ['js/holdings.js', 'js/tab-holdings.js', 'js/plan-portfolio.js', 'js/portfolio.js']) assert.doesNotMatch(read(f), /fetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
  const tab = read('js/tab-holdings.js');
  assert.match(tab, /stay in this browser only/);
  assert.match(tab, /Add your first buy/);
  assert.match(read('js/app.js'), /My holdings/);
  assert.match(read('js/tab-aftertax.js'), /Use my parcels/);
  assert.match(read('.gitignore'), /etf-holdings-backup/);
});

test('the 1 July 2027 note names the default and the apportionment method', () => {
  assert.equal(H.SPLIT_NOTE, 'Uses market value at 30 June 2027 (the default). An apportionment method is also available; check with your accountant at sale time.');
  for (const f of ['js/tab-holdings.js', 'js/tab-aftertax.js']) assert.match(read(f), /SPLIT_NOTE/);
});
