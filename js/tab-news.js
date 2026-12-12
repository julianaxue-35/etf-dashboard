import { barChart } from './charts.js';
import { safeUrl, timeAgo, filterNews, affectsLabel, splitNews } from './news.js';
import { trustBadge, esc } from './ui.js';

const PAGE = 12;
const NOTHING = 'Nothing this week that changes a long-term plan.';

const row = i => `<div style="padding:10px 0;border-top:1px solid var(--line)">
  <div><a href="${esc(safeUrl(i.link))}" target="_blank" rel="noopener noreferrer"><b>${esc(i.title)}</b></a></div>
  <div class="sub">${esc(i.publisher)} · ${esc(i.date)} ${trustBadge(i.trust)}</div></div>`;

function digestHtml(d) {
  if (!d || !d.updated_utc) return '<div class="takeaway">The first digest appears after the next weekly update.</div>';
  const n = d.official.length + d.funds.reduce((a, f) => a + f.items.length, 0);
  const old = Date.now() - Date.parse(d.updated_utc + 'Z') > 9 * 86400000;
  const unread = d.errors.length ? `Could not check ${d.errors.join(', ')} this week.` : '';
  const head = n ? `${n} thing${n === 1 ? '' : 's'} this week that could matter to a long-term plan.` : unread || NOTHING;
  return `<div class="takeaway">${esc(head)}</div>
    <div class="sub">Weekly digest, ${esc(d.updated_utc.slice(0, 10))}.${n && unread ? ' ' + esc(unread) : ''}</div>
    ${old ? '<div class="banner">This digest is more than 9 days old.</div>' : ''}
    ${d.funds.length ? `<div class="card"><h2>Changes to your funds</h2>${d.funds.map(f => `<div><b>${esc(f.ticker)}</b>${f.items.map(row).join('')}</div>`).join('')}</div>` : ''}
    ${d.official.length ? `<div class="card"><h2>Interest rates and inflation</h2>${d.official.map(row).join('')}</div>` : ''}`;
}

export function render(el, ctx) {
  const news = ctx.news || { items: [], by_topic: {}, topic_labels: {}, failed: [] };
  const funds = ctx.etfs.filter(e => e.category !== 'reference');
  const labels = news.topic_labels || {};
  const split = splitNews(news.items, funds);
  let showHidden = false;
  const f0 = ctx.store.get('news:f', { ticker: 'all', topic: 'all' });
  const counts = {};
  for (const i of split.shown) for (const t of i.topics || []) counts[t] = (counts[t] || 0) + 1;
  const topics = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  const age = news.updated_utc ? (Date.now() - Date.parse(news.updated_utc + 'Z')) / 3600000 : Infinity;
  el.innerHTML = `
  ${digestHtml(ctx.digest)}
  <details class="other" id="all"><summary>All stories this week</summary>
  <div class="sub" id="cnt"></div>
  ${age > 9 * 24 ? '<div class="banner">News has not refreshed for over 9 days. Stories below may be out of date.</div>' : ''}
  ${news.failed && news.failed.length ? `<div class="sub">Could not reach: ${esc(news.failed.join(', '))}. Other sources are shown.</div>` : ''}
  <div class="card"><h2>Stories this week by theme</h2>
    <div class="chart" style="height:${Math.max(160, topics.length * 36)}px"><canvas id="c" role="img" aria-label="Number of stories by theme"></canvas></div></div>
  <div class="card"><div class="row">
    <div><label for="nf">News affecting</label><select id="nf"><option value="all">All funds</option>${funds.map(e => `<option value="${esc(e.ticker)}">${esc(e.ticker)}</option>`).join('')}</select></div>
    <div><label for="nt">Theme</label><select id="nt"><option value="all">All themes</option>${topics.map(t => `<option value="${esc(t)}">${esc(labels[t] || t)}</option>`).join('')}</select></div></div>
    <div id="list"></div>
    <div class="sub" id="hid" hidden><button type="button" id="hidbtn" class="badge low" style="color:var(--brand)"></button> Stories about price moves are hidden. News about a change to your funds is always shown.</div>
    <div class="sub"><button type="button" id="more" class="badge low" style="color:var(--brand)" hidden>Show more</button></div>
    <details class="more"><summary>More</summary><ul class="tight">
      <li>Headlines and links only; open the story to read it. Each story shows its source's trust score. "Reported by 2+" means another outlet carried the same story, which lifts the score.</li>
      <li>"Affects" and what counts as a price-move story are keyword guesses from the headline, so some will slip through or be hidden wrongly.</li>
      <li>Google News results are search listings: the headline's real outlet (shown as "via") is not checked.</li>
      <li>Updated ${news.updated_utc ? esc(timeAgo(news.updated_utc + 'Z')) : 'never'}; refreshed weekly.</li></ul></details></div></details>`;
  const q = id => el.querySelector('#' + id);
  q('nf').value = funds.some(e => e.ticker === f0.ticker) ? f0.ticker : 'all';
  q('nt').value = topics.includes(f0.topic) ? f0.topic : 'all';
  if (topics.length) barChart(q('c'), topics.map(t => labels[t] || t), topics.map(t => counts[t]), { title: 'stories', fmt: v => Math.round(v) });
  let shown = PAGE;
  const draw = () => {
    const sel = { ticker: q('nf').value, topic: q('nt').value };
    ctx.store.set('news:f', sel);
    const list = filterNews(showHidden ? news.items : split.shown, sel), n = filterNews(split.hidden, sel).length;
    q('hid').hidden = !n;
    q('hidbtn').textContent = showHidden ? `Hide ${n} stories again` : `Show ${n} hidden stor${n === 1 ? 'y' : 'ies'}`;
    q('cnt').textContent = news.items.length
      ? `${list.length} stor${list.length === 1 ? 'y' : 'ies'} ${sel.ticker === 'all' ? 'about your funds' : 'that could affect ' + sel.ticker} this week.`
      : 'No news available yet. It appears after the next weekly refresh.';
    q('list').innerHTML = list.slice(0, shown).map(i => `
      <div style="padding:10px 0;border-top:1px solid var(--line)">
        <div><a href="${esc(safeUrl(i.link))}" target="_blank" rel="noopener noreferrer"><b>${esc(i.title)}</b></a></div>
        <div class="sub">${esc(i.source)}${i.publisher ? ' via ' + esc(i.publisher) : ''} · ${esc(timeAgo(i.published))} ${trustBadge(i.trust)}
          ${i.reported_by > 1 ? ` · Reported by ${i.reported_by} sources` : ''}</div>
        <div class="sub">Affects: ${esc(affectsLabel((i.tickers || []).filter(t => funds.some(e => e.ticker === t)), funds.length) || 'none of your funds')}</div>
      </div>`).join('') || '<div class="sub">Nothing matches this filter.</div>';
    q('more').hidden = list.length <= shown;
  };
  q('nf').onchange = q('nt').onchange = () => { shown = PAGE; draw(); };
  q('hidbtn').onclick = () => { showHidden = !showHidden; shown = PAGE; draw(); };
  q('more').onclick = () => { shown += PAGE; draw(); };
  draw();
}
