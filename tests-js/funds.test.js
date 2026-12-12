import { test } from 'node:test';
import assert from 'node:assert/strict';
import { myFunds, otherFunds, pick } from '../js/core.js';
import { specificNews } from '../js/news.js';
import { feeLabel } from '../js/ui.js';
import { prosCons } from '../js/signal.js';
import { readFileSync } from 'node:fs';

const etfs = JSON.parse(readFileSync(new URL('../config/etfs.json', import.meta.url)));
const rules = JSON.parse(readFileSync(new URL('../config/signal_rules.json', import.meta.url)));

test('only funds with a role are shown by default', () => {
  assert.deepEqual(myFunds(etfs).map(e => e.ticker).sort(), ['A200', 'ASIA', 'BGBL', 'HYLD', 'IFRA', 'MVR', 'TOLL', 'VHY']);
});

test('hidden funds, including the four single stocks, are kept', () => {
  const t = otherFunds(etfs).map(e => e.ticker);
  assert.equal(t.length, 15);
  for (const x of ['CSL', 'TCL', 'APA', 'MQG', 'NDQ', 'VAS']) assert.ok(t.includes(x), x);
});

test('a saved fund that is now hidden falls back', () => {
  const list = myFunds(etfs);
  assert.equal(pick('NDQ', list, 'A200'), 'A200');
  assert.equal(pick('VHY', list, 'A200'), 'VHY');
  assert.equal(pick('ZZZ', list, 'ZZZ'), list[0].ticker);
});

test('a fee read from the PDS is not marked unchecked', () => {
  assert.equal(feeLabel({ fee_pct: 0.25, fee_check: 'issuer_pds' }), '0.25%');
});

const cons = t => prosCons({ etf: etfs.find(e => e.ticker === t), metrics: {}, dividends: {}, holdings: {} }, rules).cons.join(' ');

test('currency wording follows each fund hedging label', () => {
  assert.match(cons('BGBL'), /not hedged/);
  assert.match(cons('ASIA'), /hedging is not stated: check the PDS/i);
  assert.doesNotMatch(cons('ASIA'), /are not hedged/);
  assert.match(cons('ASIA'), /No franking/);
  assert.doesNotMatch(cons('TOLL'), /hedg/i);
});

test('an overseas market-wide story still counts as market-wide when Australian funds are excluded from it', () => {
  const all = ['A200', 'VHY', 'BGBL', 'ASIA', 'TOLL', 'IFRA'], overseas = ['BGBL', 'ASIA', 'TOLL', 'IFRA'];
  const broad = { tickers: overseas }, narrow = { tickers: ['ASIA'] };
  assert.deepEqual(specificNews([broad, narrow], all, 0.8, overseas), [narrow]);
});
