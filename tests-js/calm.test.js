import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { splitNews } from '../js/news.js';
import { fundSignal } from '../js/signal.js';
import { myFunds, nextUpdate, isStale, staleTickers, historyNote, largestFall } from '../js/core.js';

const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const mine = myFunds(JSON.parse(read('config/etfs.json')));
const R = JSON.parse(read('config/signal_rules.json'));
const s = (title, topics = []) => ({ title, topics, tickers: ['A200'] });

test('price-move stories are hidden, other news is not', () => {
  const hide = ['ASX has its worst day since March claiming $66bn bloodbath', 'ASX 200 down 3.13% for the week', 'Australian shares sink',
    'Stocks plunge as sell-off deepens', 'Nasdaq, S&P 500 end higher with pause in tech selling', 'Nvidia sends Dell stock plunging', 'Wall Street finishes sharply lower', 'Oil declines again', 'BHP is up 28% in a year', 'Dow futures jump 700 points', 'Sharemarket closes higher', 'Tech shares tumble'];
  const keep = ['RBA raises cash rate to 4.35%', 'Unemployment rises to 4.5%', 'Telstra announces half-year dividend', 'Federal Reserve holds interest rates'];
  const out = splitNews([...hide, ...keep].map(t => s(t)), mine);
  assert.deepEqual(out.shown.map(i => i.title), keep);
  assert.equal(out.hidden.length, hide.length);
  assert.equal(splitNews([s('Markets on edge', ['selloff'])], mine).hidden.length, 1);
});

test('a story naming my fund about a fee, index, closure, merger or distribution change is never hidden', () => {
  const titles = ['A200 fee cut as shares plunge', 'VHY index change after market sell-off', 'MVR to close after 30% fall',
    'ASIA merger announced as tech stocks slump', 'HYLD distribution cut as ASX falls', 'Betashares Australia 200 ETF lowers fees amid crash'];
  assert.equal(splitNews(titles.map(t => s(t, ['selloff'])), mine).hidden.length, 0);
  assert.equal(splitNews([s('Shares plunge as fees rise'), s('VAS fee cut as shares plunge'), s('A200 shares plunge')], mine).hidden.length, 3);
});

const m = (o = {}) => ({ drawdown_from_peak: -0.02, ma200_gap: 0.02, ret_12m: 0.08, cagr_3y: 0.1, last_date: '2026-12-11', history_years: 8, ...o });
const sig = (metrics, extra = {}) => fundSignal({ ticker: 'A200', metrics, now: new Date('2026-12-12'), trustPrice: { crosscheck: true }, ...extra }, R);

test('a short-term fall or bad headlines never raise Watch', () => {
  const crash = m({ drawdown_from_peak: -0.35, ma200_gap: -0.2, ret_12m: -0.25 });
  assert.equal(sig(crash).level, 'Keep');
  const neg = Array.from({ length: 20 }, () => ({ tickers: ['A200'], tone: 'negative' }));
  assert.equal(sig(m(), { news: neg }).level, 'Keep');
});

test('long-term loss and data problems still flag', () => {
  assert.equal(sig(m({ cagr_3y: -0.01 })).level, 'Watch');
  assert.equal(sig(m({ cagr_3y: -0.05, drawdown_from_peak: -0.35 })).level, 'Review');
  assert.equal(sig(m({ last_date: '2026-11-01' })).level, 'Watch');
  assert.equal(sig(m({ last_date: '2026-12-04' })).level, 'Keep');                // a week old is normal
  assert.equal(sig(m(), { trustPrice: { crosscheck: false } }).level, 'Watch');
  assert.equal(sig(m({ cagr_3y: null })).level, 'Keep');                           // young fund: data checks only
});

test('old-data warnings wait 9 days', () => {
  const now = new Date('2026-12-20T00:00:00Z');
  assert.equal(isStale({ updated_utc: '2026-12-12T00:00:00' }, now), false);
  assert.equal(isStale({ updated_utc: '2026-12-10T00:00:00' }, now), true);
  assert.equal(R.stale_days, 10);
  assert.deepEqual(staleTickers({ A: { last_date: '2026-12-10' }, B: { last_date: '2026-12-09' } }, now), ['B']);   // 10 days ok, 11 not
});

test('next update is the following Saturday in Melbourne', () => {
  const at = (u, now) => nextUpdate(u, new Date(now));
  assert.equal(at('2026-12-11T22:30:00', '2026-12-13T00:00:00Z'), '2026-12-19');   // ran Saturday 12 Dec
  assert.equal(at('2026-12-10T10:00:00', '2026-12-10T12:00:00Z'), '2026-12-12');   // Thursday
  assert.equal(at('2026-12-04T22:30:00', '2026-12-16T00:00:00Z'), '2026-12-19');   // a run was missed
});

test('no dip buying prompts remain', () => {
  const pages = ['js/app.js', 'js/tab-funds.js', 'js/tab-plan.js', 'js/signal.js', 'js/tab-falls.js'].map(read).join(' ');
  assert.doesNotMatch(pages, /buy level|dip level|buy-the-dip|Dips tab|cash set aside/i);
  assert.equal(fs.existsSync(new URL('../js/tab-dips.js', import.meta.url)), false);
});

test('headlines about the RBA, the cash rate, interest rates or inflation are never hidden', () => {
  const titles = ['ASX plunges as RBA lifts rates', 'Shares slump after cash rate decision', 'Stocks tumble on interest rate fears',
    'Wall Street sinks as interest-rate hopes fade', 'Markets crash as inflation surges'];
  const out = splitNews(titles.map(t => s(t, ['selloff'])), mine);
  assert.equal(out.hidden.length, 0);
  assert.equal(splitNews([s('Stocks plunge as AI fears mount')], mine).hidden.length, 1);
});

test('the short-history note depends on whether the history reaches back to February 2020', () => {
  assert.match(historyNote({ first_date: '2016-12-12', history_years: 10 }), /includes the 2020 COVID fall/);
  assert.match(historyNote({ first_date: '2020-02-28', history_years: 6.8 }), /includes the 2020 COVID fall/);
  assert.match(historyNote({ first_date: '2020-03-02', history_years: 6.8 }), /Only 6\.8 years.*may not include a major crash/);
});

test('Funds charts 3-year returns and Compare shows the largest fall in history', () => {
  assert.doesNotMatch(read('js/tab-funds.js'), /below the peak|below 3-year peak|drawdown_from_peak/i);
  assert.match(read('js/tab-funds.js'), /3-year return/i);
  assert.match(read('js/tab-compare.js'), /Largest fall in history/);
  assert.doesNotMatch(read('js/tab-compare.js'), /Below peak/);
  assert.equal(largestFall({ falls: [{ depth: -0.36 }, { depth: -0.14 }] }), -0.36);
  assert.equal(largestFall({ falls: [] }), 0);
  assert.equal(largestFall({}), null);
});
