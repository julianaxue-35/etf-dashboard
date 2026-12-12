import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { targetFunds, watchFunds, blendedFee, holdingValues, splitBudgets, furthestBelow, toUnits, planBuys, smallFirstBuys } from '../js/portfolio.js';
import { getHoldings, setUnits, HOLDINGS_KEY } from '../js/holdings.js';
import { makeStore, roleLabel } from '../js/core.js';

const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const etfs = JSON.parse(read('config/etfs.json'));
const funds = targetFunds(etfs);
const by = t => etfs.find(e => e.ticker === t);
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} != ${b}`);
const memory = () => { const m = new Map(); return makeStore({ getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }); };
const PRICES = { A200: 150, BGBL: 80, VHY: 75, IFRA: 22, ASIA: 13 };

test('five target funds in order, adding to 100%, with the watchlist apart', () => {
  assert.deepEqual(funds.map(e => [e.ticker, e.target_pct]), [['A200', 35], ['BGBL', 20], ['VHY', 20], ['IFRA', 15], ['ASIA', 10]]);
  assert.deepEqual(watchFunds(etfs).map(e => e.ticker).sort(), ['HYLD', 'MVR', 'TOLL']);
  for (const e of watchFunds(etfs)) assert.ok(e.watch_reason && !e.target_pct);
  assert.deepEqual([by('ASIA').cap_pct, by('ASIA').skip_above_pct], [10, 12]);
});

test('role labels', () => {
  assert.equal(roleLabel(by('VHY')), 'Higher dividends, can vary');
  assert.equal(roleLabel(by('IFRA')), 'Steady real-asset income');
  assert.equal(roleLabel(by('ASIA')), 'High risk');
});

test('blended management fee is about 0.18% a year', () => close(blendedFee(funds), 0.177));

test('holdings are stored as units under one key, and other fields survive', () => {
  const s = memory();
  assert.equal(HOLDINGS_KEY, 'holdings');
  assert.deepEqual(getHoldings(s), { v: 1, units: {} });
  s.set('holdings', { v: 1, units: { A200: 2 }, lots: [{ x: 1 }] });
  setUnits(s, 'BGBL', 5);
  assert.deepEqual(getHoldings(s), { v: 1, units: { A200: 2, BGBL: 5 }, lots: [{ x: 1 }] });
  setUnits(s, 'A200', 0); setUnits(s, 'BGBL', NaN);
  assert.deepEqual(getHoldings(s).units, {});
  assert.deepEqual(holdingValues(funds, { A200: 2 }, PRICES), { values: { A200: 300, BGBL: 0, VHY: 0, IFRA: 0, ASIA: 0 }, total: 300 });
});

test('with nothing held, money splits by target', () => {
  const b = splitBudgets(2000, funds, {});
  for (const [t, v] of [['A200', 700], ['BGBL', 400], ['VHY', 400], ['IFRA', 300], ['ASIA', 200]]) close(b[t], v);
});

test('money moves funds toward target and is always fully allocated', () => {
  const b = splitBudgets(2000, funds, { A200: 6000, BGBL: 1000, VHY: 1000, IFRA: 1000, ASIA: 500 });
  assert.equal(b.A200, 0);
  assert.ok(b.BGBL > 400 && b.VHY > 400);
  close(Object.values(b).reduce((a, x) => a + x, 0), 2000);
});

const at = asia => { const rest = 10000 - asia; return { A200: rest * 35 / 90, BGBL: rest * 20 / 90, VHY: rest * 20 / 90, IFRA: rest * 15 / 90, ASIA: asia }; };

test('ASIA still gets money between 10% and 12%, and none above 12%', () => {
  assert.ok(splitBudgets(2000, funds, at(1100)).ASIA > 150);
  assert.ok(splitBudgets(2000, funds, at(1200)).ASIA > 150);
  assert.equal(splitBudgets(2000, funds, at(1250)).ASIA, 0);
});

test('single-fund pick: furthest below target, never pushing ASIA past 12%', () => {
  assert.equal(furthestBelow(2000, funds, {}), 'A200');
  assert.equal(furthestBelow(2000, funds, { A200: 6000, BGBL: 100, VHY: 2000, IFRA: 1500, ASIA: 1000 }), 'BGBL');
  const low = { A200: 3900, BGBL: 2200, VHY: 2200, IFRA: 1700, ASIA: 0 };
  assert.notEqual(furthestBelow(2000, funds, low), 'ASIA');     // all of it would be about 17%
  assert.equal(furthestBelow(500, funds, low), 'ASIA');
});

test('buys are whole units with leftover cash, after brokerage', () => {
  assert.deepEqual(toUnits(700, 150, 0), { budget: 700, units: 4, cost: 600, fee: 0, leftover: 100 });
  assert.deepEqual(toUnits(700, 150, 101), { budget: 700, units: 3, cost: 450, fee: 101, leftover: 149 });
  assert.deepEqual(toUnits(100, 150, 10), { budget: 100, units: 0, cost: 0, fee: 0, leftover: 100 });
});

test('with no brokerage there is a split; with brokerage the single fund comes too', () => {
  const free = planBuys({ amount: 2000, funds, units: {}, prices: PRICES, brokerage: 0 });
  assert.equal(free.single, null);
  assert.deepEqual(free.split.map(x => [x.ticker, x.units]), [['A200', 4], ['BGBL', 5], ['VHY', 6], ['IFRA', 15], ['ASIA', 16]]);
  assert.equal(free.remainder, 12);
  const paid = planBuys({ amount: 2000, funds, units: {}, prices: PRICES, brokerage: 10 });
  assert.deepEqual([paid.single.ticker, paid.single.units, paid.single.leftover], ['A200', 13, 40]);
  assert.equal(paid.split.length, 5);
});

test('a first purchase under $500 is flagged, a top-up is not', () => {
  const buys = planBuys({ amount: 2000, funds, units: { BGBL: 1 }, prices: PRICES, brokerage: 0 }).split;
  const flagged = smallFirstBuys(buys, { BGBL: 1 });
  assert.ok(flagged.includes('ASIA') && !flagged.includes('BGBL'));
  assert.deepEqual(smallFirstBuys([{ ticker: 'A200', units: 4, cost: 600 }, { ticker: 'VHY', units: 0, cost: 0 }], {}), []);
});

test('the tabs: portfolio first on Plan, old tools closed, watchlist apart', () => {
  const plan = read('js/tab-plan.js');
  assert.match(plan, /portfolioCards/);
  assert.match(read('js/plan-portfolio.js'), /My portfolio/);
  assert.match(plan, /<details class="other"[^>]*><summary>Other tools/);
  assert.doesNotMatch(plan, /id="sb"/);                       // brokerage is one shared setting
  assert.match(read('js/tab-funds.js'), /Watchlist, not to buy/);
  for (const f of ['js/tab-compare.js', 'js/tab-dividends.js']) assert.match(read(f), /Show watchlist/);
});

test('watchlist funds are never labelled Keep', () => {
  const t = read('js/tab-funds.js');
  assert.match(t, /<th>Fund<\/th><th>Why not now<\/th><\/tr>/);
  assert.match(t, /Watchlist: not to buy/);
});

// 11 Dec 2026 prices and a first buy, both scaled by 3 (same units; no real amount in a public repo).
const DEC11 = { A200: 445.89, BGBL: 256.89, VHY: 255.96, IFRA: 77.46, ASIA: 49.41 };

test('leftover cash buys one more unit at a time for the fund furthest below target', () => {
  const r = planBuys({ amount: 24000, funds, units: {}, prices: DEC11, brokerage: 0 });
  assert.deepEqual(r.split.map(x => [x.ticker, x.units]), [['A200', 19], ['BGBL', 18], ['VHY', 19], ['IFRA', 47], ['ASIA', 48]]);
  close(r.remainder, 28.53);
  close(r.split.reduce((a, x) => a + x.cost, 0) + r.remainder, 24000);
});

test('the top-up never takes ASIA past 12%', () => {
  const prices = { A200: 5000, BGBL: 5000, VHY: 5000, IFRA: 5000, ASIA: 10 };
  const r = planBuys({ amount: 2000, funds, units: {}, prices, brokerage: 0 });
  assert.equal(r.split.find(x => x.ticker === 'ASIA').units, 24);      // 12% of 2000
  close(r.remainder, 1760);
  const over = planBuys({ amount: 2000, funds, units: { ASIA: 200 }, prices: { ...prices, ASIA: 10, A200: 90 }, brokerage: 0 });
  assert.equal(over.split.find(x => x.ticker === 'ASIA').units, 0);
});

test('a top-up into a fund not yet being bought pays its brokerage', () => {
  const r = planBuys({ amount: 2000, funds, units: {}, prices: PRICES, brokerage: 10 });
  close(r.split.reduce((a, x) => a + x.cost + x.fee, 0) + r.remainder, 2000);
  assert.ok(r.remainder >= 0 && r.split.every(x => x.fee === (x.units ? 10 : 0)));
});

test('the TOLL reason is marked verified', () => {
  assert.match(by('TOLL').watch_reason, /FTSE Developed Core Infrastructure 50\/50 Hedged.*Verified/);
});
