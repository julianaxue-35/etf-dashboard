import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { digest, julyChecklist, july2027Check } from '../tools/issues.mjs';
import { APP_VERSION } from '../js/config.js';

const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const now = new Date('2026-12-18T22:00:00Z');                       // Saturday 19 Dec in Melbourne
const item = (title, extra = {}) => ({ title, link: 'https://example.com/a', publisher: 'Outlet', date: '2026-12-16', trust: { score: 60 }, ...extra });
const dg = (official = [], funds = [], extra = {}) => ({ updated_utc: '2026-12-18T22:00:00', official, funds, errors: [], ...extra });

test('an issue opens for a fund change, an RBA decision or a CPI release', () => {
  const d = digest(dg([item('RBA held the cash rate target at 4.85%', { publisher: 'Reserve Bank of Australia' })], [{ ticker: 'A200', items: [item('A200 cuts its fee')] }]), now);
  assert.equal(d.title, 'Weekly digest: 19 Dec 2026');
  assert.match(d.body, /Changes to your funds[\s\S]*A200[\s\S]*A200 cuts its fee/);
  assert.match(d.body, /Interest rates and inflation[\s\S]*RBA held/);
  assert.match(d.body, /Reserve Bank of Australia, 16 Dec, trust 60\/100/);
});

test('otherwise there is no issue, including when nothing could be read or the digest is old', () => {
  assert.equal(digest(dg(), now), null);
  assert.equal(digest(dg([], [], { errors: ['RBA cash rate'] }), now), null);
  assert.equal(digest(null, now), null);
  assert.equal(digest({ ...dg([item('x')]), updated_utc: '2026-12-11T22:00:00' }, now), null);
});

test('headlines cannot mention people, link other issues or break the list', () => {
  const b = digest(dg([], [{ ticker: 'A200', items: [item('A200 @someone see #12 [x](y)\nnew line', { link: 'javascript:alert(1)' })] }]), now).body;
  assert.doesNotMatch(b, /@someone|#12|javascript:|\]\(y\)|\nnew line/);
});

test('issues and digests can only use public files', () => {
  const src = read('tools/issues.mjs') + read('tools/open-issue.sh');
  assert.doesNotMatch(src, /holdings\.js|portfolio:in|localStorage|etf-holdings-backup/);
});

test('the yearly checklist has the five jobs', () => {
  const c = julyChecklist(new Date('2027-06-30T22:00:00Z'));
  assert.equal(c.title, 'Yearly check: 1 July 2027');
  assert.equal(c.body.split('## Annual tax settings review')[0].match(/- \[ \]/g).length, 5);
  for (const w of [/holdings backup/, /distributions and franking/, /AMMA/, /new money, not selling/, /HYLD and TOLL.*2028/]) assert.match(c.body, w);
});

test('the one-off 2027 check reports which 30 June prices were saved, in 2027 only', () => {
  const when = new Date('2027-07-03T06:00:00Z');
  const c = july2027Check({ A200: { date: '2027-06-30', close: 150 } }, ['A200', 'VHY'], when);
  assert.match(c.body, /A200: saved \(\$150, 2027-06-30\)/);
  assert.match(c.body, /VHY: \*\*missing\*\*/);
  assert.equal(july2027Check({}, ['A200'], new Date('2028-07-03T06:00:00Z')), null);
});

test('schedules: digest after the weekly refresh, reminders on 1 July and 3 July 2027', () => {
  const r = read('.github/workflows/refresh.yml'), y = read('.github/workflows/reminders.yml');
  assert.match(r, /issues: write/);
  assert.match(r, /open-issue\.sh digest/);
  assert.match(r, /continue-on-error: true/);
  assert.match(y, /cron: "0 22 30 6 \*"/);
  assert.match(y, /cron: "0 6 3 7 \*"/);
});

test('README and changelog', () => {
  const readme = read('README.md');
  for (const h of [/## What each tab is for/, /## Weekly schedule/, /## Where your data lives/, /## Back up and restore/, /## If GitHub switches the schedule off/]) assert.match(readme, h);
  const log = read('CHANGELOG.md');
  for (let n = 1; n <= 10; n++) assert.match(log, new RegExp(`## 2026-12-12\\.${n}\\b`));
  assert.ok(log.indexOf(`## ${APP_VERSION}`) === log.indexOf('## '), 'newest entry is the current version');
});

test('the one yearly issue has a second section for tax settings and each fund fee', () => {
  const b = julyChecklist(new Date('2027-06-30T22:00:00Z')).body;
  assert.match(b, /## Annual tax settings review/);
  for (const w of [/Tax brackets/, /Medicare levy/, /Capital gains tax rules/, /Super settings/]) assert.match(b, w);
  for (const t of ['A200', 'BGBL', 'VHY', 'IFRA', 'ASIA', 'HYLD', 'TOLL', 'MVR']) assert.match(b, new RegExp(`- \\[ \\] ${t}: \\d`));
});

test('News shows the digest first and keeps every story in a closed section', () => {
  const n = read('js/tab-news.js');
  assert.match(n, /Nothing this week that changes a long-term plan\./);
  assert.match(n, /<details class="other"[^>]*><summary>All stories this week/);
});
