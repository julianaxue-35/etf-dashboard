// Pure helpers for the News tab.
export function safeUrl(u) {
  try { const p = new URL(u); return p.protocol === 'https:' || p.protocol === 'http:' ? u : '#'; } catch { return '#'; }
}

export function timeAgo(iso, now = new Date()) {
  const t = Date.parse(iso || '');
  if (Number.isNaN(t)) return '';
  const mins = Math.floor((now.getTime() - t) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

export function filterNews(items, { ticker = 'all', topic = 'all' } = {}) {
  return (items || []).filter(i => (ticker === 'all' || (i.tickers || []).includes(ticker)) && (topic === 'all' || (i.topics || []).includes(topic)));
}

export function affectsLabel(tickers, totalFunds) {
  if (!tickers || !tickers.length) return '';
  if (tickers.length >= totalFunds * 0.8) return 'Most funds';
  return tickers.length <= 4 ? tickers.join(', ') : tickers.slice(0, 4).join(', ') + ` +${tickers.length - 4} more`;
}

// Calm mode: headlines about prices moving are hidden, unless they report a change to one of my funds.
const PRICE_MOVE = new RegExp('\\b(?:' + [
  'fall(?:s|ing|en)?', 'fell', 'drop(?:s|ped|ping)?', 'slid(?:e|es|ing)?', 'sink(?:s|ing)?', 'sank', 'plung\\w*', 'tumbl\\w*', 'slump\\w*',
  'crash\\w*', 'rout', 'sell(?:s|ing)?[- ]?off', 'sell everything', 'bloodbath', 'wipe(?:s|d)?', 'wipeout', 'correction', 'bear market',
  'bull market', 'surg(?:e|es|ed|ing)', 'declin(?:e|es|ed|ing)', '(?:end|close|finish)(?:s|es|ed|ing)? (?:sharply )?(?:higher|lower)', 'soar\\w*', 'jump(?:s|ed|ing)?', 'rall(?:y|ies|ied|ying)', 'rebound\\w*', 'record high', 'worst (?:day|week|month)',
  'best (?:day|week)', 'share price', '(?:up|down) \\d+(?:\\.\\d+)? ?(?:%|per ?cent|points)',
  '(?:shares?|stocks?|sharemarket|markets?|ASX(?: 200)?|index)\\b.{0,40}\\b(?:rises?|rose|gains?|higher|lower|climb\\w*|dips?|sharply)',
].join('|') + ')(?![\\w])', 'i');
// Kept in step with FUND_CHANGE in etf/news.py.
const FUND_CHANGE = /\b(?:fees?|management costs?|index change|new index|closure|clos(?:e|es|ing) (?:the )?(?:fund|etf)|to close|delist\w*|terminat\w*|wind(?:ing|s)?[ -]?up|merg\w*|distributions?|dividends?)\b|\b(?:chang|switch|replac)\w*\b.*\bindex\b/i;

const namesFund = (title, funds) => (funds || []).some(e => new RegExp(`(?<!\\w)${e.ticker}(?!\\w)`).test(title)
  || title.toLowerCase().includes(e.name.replace(/\s+ETF$/, '').toLowerCase()));

export const isFundChange = (title, funds) => FUND_CHANGE.test(title || '') && namesFund(title || '', funds);

// Interest rates and inflation matter to a long-term plan: never hidden.
const ALWAYS = /\b(?:RBA|cash rates?|interest[- ]rates?|inflation)\b/i;

export function splitNews(items, myFunds) {
  const shown = [], hidden = [];
  for (const i of items || []) {
    const move = PRICE_MOVE.test(i.title || '') || (i.topics || []).includes('selloff');
    (move && !ALWAYS.test(i.title || '') && !isFundChange(i.title, myFunds) ? hidden : shown).push(i);
  }
  return { shown, hidden };
}
