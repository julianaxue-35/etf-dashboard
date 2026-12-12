// Text for the GitHub issues. The repository is public: this reads public files only
// (news headlines, fund list, saved prices) and can never see what anyone holds.
import fs from 'node:fs';
import { safeUrl } from '../js/news.js';

const day = (d, opts) => new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Melbourne', ...opts }).format(d);
const fullDate = d => day(d, { day: 'numeric', month: 'short', year: 'numeric' });
const year = d => +day(d, { year: 'numeric' });
// Headlines are other people's text: no @mentions, issue links, markdown or line breaks.
const plain = s => String(s).replace(/\s+/g, ' ').replace(/[[\]<>`*_|\\]/g, ' ').replace(/([@#])/g, '$1​').trim();

function line(s) {
  const url = safeUrl(s.link), text = plain(s.title);
  const title = url === '#' ? text : `[${text}](${encodeURI(url).replace(/\(/g, '%28').replace(/\)/g, '%29')})`;
  return `- ${title} (${plain(s.publisher)}, ${day(new Date(s.date), { day: 'numeric', month: 'short' })}, trust ${s.trust.score}/100)`;
}

// An issue only when there is something: a fund change, an RBA decision or a CPI release.
export function digest(d, now = new Date()) {
  if (!d || !d.updated_utc || now - Date.parse(d.updated_utc + 'Z') > 2 * 86400000) return null;
  if (!d.funds.length && !d.official.length) return null;
  const parts = [];
  if (d.funds.length) parts.push('### Changes to your funds', ...d.funds.flatMap(f => [`**${plain(f.ticker)}**`, ...f.items.map(line)]), '');
  if (d.official.length) parts.push('### Interest rates and inflation', ...d.official.map(line), '');
  if (d.errors.length) parts.push(`**Could not check: ${plain(d.errors.join(', '))}.**`, '');
  parts.push('_Public information only. Fund changes come from a headline search and can miss some._');
  return { title: `Weekly digest: ${fullDate(now)}`, body: parts.join('\n') };
}

export function julyChecklist(now = new Date(), funds = json('config/etfs.json') || []) {
  return { title: `Yearly check: 1 July ${year(now)}`, body: [
    '- [ ] Export a fresh holdings backup (My holdings tab).',
    "- [ ] Enter last year's distributions and franking from the fund tax statements.",
    '- [ ] Note the cost base adjustments on each AMMA statement for your accountant.',
    '- [ ] Check held % against target, and plan rebalancing with new money, not selling.',
    '- [ ] Review the watchlist (HYLD and TOLL: revisit in 2028).',
    '', '## Annual tax settings review',
    'Check each against the ATO and issuer pages, then update config/tax.json or config/etfs.json.',
    '- [ ] Tax brackets',
    '- [ ] Medicare levy and its thresholds',
    '- [ ] Capital gains tax rules',
    '- [ ] Super settings (contribution and earnings tax)',
    '', "Fund fees, from each fund's latest PDS (tick when it matches):",
    ...funds.filter(e => e.role).map(e => `- [ ] ${e.ticker}: ${e.fee_pct}% a year${e.fee_url ? ` ([issuer page](${e.fee_url}))` : ''}`),
    '', '_Keep figures from your holdings out of this issue: the repository is public._'].join('\n') };
}

export function july2027Check(prices, tickers, now = new Date()) {
  if (year(now) !== 2027) return null;
  return { title: 'Check: 30 June 2027 prices saved (3 July 2027)', body: [
    'Saved in data/cgt_prices.json:',
    ...tickers.map(t => (prices[t] ? `- ${t}: saved ($${prices[t].close}, ${prices[t].date})` : `- ${t}: **missing**`)),
    '', '- [ ] If any are missing, run "Refresh ETF data" again from the Actions tab.',
    '- [ ] Open My holdings and confirm the 1 July 2027 split shows under Tax rules for a buy made before July 2027.',
    '', '_Keep figures from your holdings out of this issue: the repository is public._'].join('\n') };
}

function json(p) { try { return JSON.parse(fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8')); } catch { return null; } }

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const kind = process.argv[2];
  const out = kind === 'digest' ? digest(json('data/digest.json'))
    : kind === 'july' ? julyChecklist()
      : kind === 'july2027' ? july2027Check(json('data/cgt_prices.json') || {}, (json('config/etfs.json') || []).filter(e => e.role).map(e => e.ticker))
        : (() => { throw new Error('Use: digest, july or july2027'); })();
  if (out) process.stdout.write(`${out.title}\n\n${out.body}\n`);
}
