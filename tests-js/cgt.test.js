import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { afterTaxOutcome, cgtOnSale } from '../js/tax.js';

const R = JSON.parse(fs.readFileSync(new URL('../config/tax.json', import.meta.url)));
const close = (a, b, tol = 1) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

// Worked example, checkable by hand: $20,000, 9% a year for 10 years, 3.4% paid out (71% franked),
// $100,000 other income while holding, $30,000 in the year of sale, 2.5% inflation.
const EXAMPLE = { principal: 20000, annualReturn: 0.09, years: 10, yieldPct: 0.034, frankingPct: 0.71, otherIncome: 100000, saleIncome: 30000, cgtRule: 'indexed' };

test('worked example: value, cost base, indexed cost base, real gain and tax', () => {
  const o = afterTaxOutcome(EXAMPLE, R);
  close(o.value, 45703.39); close(o.cost, 28996.43); close(o.indexed_cost, 35513.68); close(o.real_gain, 10189.71);
  close(o.cgt_marginal, 2133.35);        // 15% income tax 1528.46 + Medicare 604.89
  assert.equal(o.cgt_min_topup, 1528.46);   // 30% of the gain (3056.91) less the 1528.46 income tax, to the cent
  close(o.cgt, 3661.81, 0.01); close(o.net, 42041.58, 0.01);
});

test('each reinvested payout is indexed from the year it was received, not from day one', () => {
  const o = afterTaxOutcome(EXAMPLE, R);
  assert.ok(o.indexed_cost < o.cost * Math.pow(1.025, 10) - 1000);
  close(afterTaxOutcome({ ...EXAMPLE, yieldPct: 0 }, R).indexed_cost, 20000 * Math.pow(1.025, 10));   // nothing reinvested
});

test('income support recipients pay no 30% minimum', () => {
  const o = afterTaxOutcome({ ...EXAMPLE, incomeSupport: true }, R);
  assert.equal(o.cgt_min_topup, 0); close(o.cgt, 2133.35);
});

test('no top-up when the marginal rate is already 30% or more', () => {
  assert.equal(afterTaxOutcome({ ...EXAMPLE, saleIncome: 100000 }, R).cgt_min_topup, 0);
});

test('the Medicare levy does not count towards the 30%', () => {
  const t = cgtOnSale({ gain: 10000, heldMonths: 120, otherIncome: 100000, cgtRule: 'indexed', indexedCost: 0, value: 10000 }, R);
  close(t, 3200, 0.01);                  // 30% income tax + 2% Medicare, no top-up
});

test('the 50% discount rule has no minimum tax', () => {
  const o = afterTaxOutcome({ ...EXAMPLE, cgtRule: 'current' }, R);
  assert.equal(o.cgt_min_topup, 0);
});

test('law settings record that the change is enacted', () => {
  assert.match(R.cgt_reform.status, /Royal Assent 26 June 2026/);
  assert.equal(R.cgt_reform.min_rate, 0.30);
  assert.doesNotMatch(JSON.stringify(R.cgt_reform) + fs.readFileSync(new URL('../js/tab-aftertax.js', import.meta.url)), /proposed|not yet law/i);
});
