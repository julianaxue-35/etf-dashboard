"""News feed: parse public RSS/Atom feeds, keep only items relevant to the watched funds,
tag them, merge duplicates across outlets (which doubles as a cross-check) and score trust.
Titles and links only: no article text is copied. Tone is a keyword guess, not analysis."""
from __future__ import annotations
import json, re, urllib.request
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlparse
from defusedxml import ElementTree as ET   # refuses entity tricks / external entities
from etf.trust import trust_score

STOP = set("the and for with from that this will after over into amid says say new more than have has its are was were but not out how why what who".split())
MAX_BYTES = 2_000_000


def _local(tag):
    return tag.split("}")[-1]


def _parse_date(s):
    if not s:
        return None
    s = s.strip()
    try:
        dt = parsedate_to_datetime(s)
    except Exception:
        try:
            dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        except Exception:
            return None
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


def parse_feed(data):
    try:
        root = ET.fromstring(data)
    except Exception:
        return []
    out = []
    for el in root.iter():
        if _local(el.tag) not in ("item", "entry"):
            continue
        f = {}
        for c in el:
            n = _local(c.tag)
            if n == "title" and "title" not in f:
                f["title"] = (c.text or "").strip()
            elif n == "link" and "link" not in f:
                f["link"] = (c.attrib.get("href") or c.text or "").strip()
            elif n in ("pubDate", "published", "updated", "date") and "published" not in f:
                f["published"] = _parse_date(c.text)
        if f.get("title") and f.get("link"):
            out.append({"title": f["title"], "link": f["link"], "published": f.get("published")})
        if len(out) >= 60:
            break
    return out


def _matcher(words, case_sensitive=False):
    if not words:
        return None
    pat = "|".join(re.escape(w) for w in sorted(words, key=len, reverse=True))
    return re.compile(r"(?<![\w])(?:%s)(?![\w])" % pat, 0 if case_sensitive else re.I)


def _mentions(title, rule):
    return any(m and m.search(title or "") for m in (_matcher(rule.get("keywords", [])), _matcher(rule.get("case_sensitive", []), True)))


# Kept in step with isFundChange in js/news.js.
FUND_CHANGE = re.compile(r"\b(?:fees?|management costs?|index change|new index|closure|clos(?:e|es|ing) (?:the )?(?:fund|etf)|to close|"
                         r"delist\w*|terminat\w*|wind(?:ing|s)?[ -]?up|merg\w*|distributions?|dividends?)\b|\b(?:chang|switch|replac)\w*\b.*\bindex\b", re.I)


def funds_named(title, etfs):
    """My funds (those with a role) named in the headline, by ticker (capitals) or fund name."""
    out = []
    for e in etfs:
        if not e.get("role"):
            continue
        name = re.sub(r"\s+ETF$", "", e.get("name", ""))
        if re.search(r"(?<!\w)%s(?!\w)" % re.escape(e["ticker"]), title or "") or (name and name.lower() in (title or "").lower()):
            out.append(e["ticker"])
    return out


def tag_item(title, rules, etfs, source_id=None):
    topics, tickers = [], set()
    au = rules.get("au_only", {})
    au_ok = not au or source_id in au.get("sources", []) or _mentions(title, au)
    for name, t in rules["topics"].items():
        if not _mentions(title, t) or (not au_ok and name in au.get("topics", [])):
            continue
        topics.append(name)
        tickers.update(t.get("tickers", []))
        cats = set(t.get("categories", []))
        tickers.update(e["ticker"] for e in etfs if e["category"] in cats and e["category"] != "reference")
    if not au_ok:      # Australian funds need an Australian link in the headline
        tickers -= set(au["tickers"])
    neg = len(_matcher(rules.get("negative", [])).findall(title or "")) if rules.get("negative") else 0
    pos = len(_matcher(rules.get("positive", [])).findall(title or "")) if rules.get("positive") else 0
    tone = "negative" if neg > pos else "positive" if pos > neg else "neutral"
    cm = _matcher(rules.get("context", []))
    context = bool(cm.search(title or "")) if cm else True
    named = funds_named(title, etfs)
    if named and FUND_CHANGE.search(title or ""):      # news about my own fund is always collected
        topics.append("fund_change"); tickers.update(named); context = True
    return {"topics": topics, "tickers": sorted(tickers), "tone": tone, "context": context}


def _tokens(s):
    return {w for w in re.findall(r"[a-z0-9&]+", (s or "").lower()) if len(w) >= 3 and w not in STOP}


def same_story(a, b, threshold=0.5):
    ta, tb = _tokens(a), _tokens(b)
    if not ta or not tb:
        return False
    return len(ta & tb) / len(ta | tb) >= threshold


def _safe_link(u):
    try:
        return urlparse(u).scheme in ("http", "https")
    except Exception:
        return False


def _is_opinion(link):
    return any(p in (link or "").lower() for p in ("/opinion/", "/commentisfree/", "/comment/"))


def plan_news(cands, sources, limit=60):
    """Every fund change from the week, before any display cap."""
    out = []
    for c in cands:
        if "fund_change" not in c["topics"] or any(same_story(x["title"], c["title"]) for x in out):
            continue
        src = dict(sources.get(c["source_id"]) or {"type": "aggregator", "name": "Unrated source", "scores": {"primary": 5, "independent": 5, "transparent": 5, "timely": 5}, "reasons": {}})
        if _is_opinion(c["link"]):
            src["type"] = "opinion"
        ts = trust_score(src, None)
        out.append({"title": c["title"], "publisher": c.get("publisher") or src.get("name", c["source_id"]), "link": c["link"], "published": c["published"],
                    "topics": c["topics"], "tickers": funds_named(c["title"], c["etfs"]), "score": ts["score"], "reasons": ts["reasons"]})
    return out[:limit]


# Holding names come from the weekly fund data. Only full names: never one ordinary word such as
# "Origin", "Genesis" or "Evolution". Distinctive one-word names and ASX codes are listed in news_rules.json.
def holding_names(holdings, etfs):
    au = {e["ticker"] for e in etfs if e.get("region") == "au" and e.get("role")}
    out = set()
    for t in au:
        for h in (holdings.get(t) or {}).get("top", []):
            name = re.sub(r"\s+(?:Ltd|Limited|plc|Inc\.?)$", "", str(h.get("name", "")).strip())
            if " " in name or re.search(r"\d", name):
                out.add(name)
    return sorted(out)


def with_holding_names(rules, holdings, etfs):
    au = rules.get("au_only", {})
    return {**rules, "au_only": {**au, "keywords": au.get("keywords", []) + holding_names(holdings, etfs)}}


def build_news(raw, sources, rules, etfs, now, max_age_days=7, cap=80, per_source=12):
    failed = sorted(k for k, v in raw.items() if v is None)
    cands, week = [], []
    for sid, items in raw.items():
        for it in items or []:
            if not _safe_link(it.get("link")) or not it.get("published"):
                continue
            pub = datetime.fromisoformat(it["published"])
            if pub.tzinfo is None:
                pub = pub.replace(tzinfo=timezone.utc)
            n = now if now.tzinfo else now.replace(tzinfo=timezone.utc)
            if pub < n - timedelta(days=max_age_days) or pub > n + timedelta(days=1):
                continue
            title, publisher = it["title"], None
            if sources.get(sid, {}).get("type") == "aggregator" and " - " in title:    # Google News appends the outlet
                title, publisher = (x.strip() for x in title.rsplit(" - ", 1))
            tag = tag_item(title, rules, etfs, source_id=sid)
            week.append({**it, **tag, "title": title, "publisher": publisher, "source_id": sid, "etfs": etfs})
            if not tag["topics"] or not tag["context"]:
                continue
            # Identity for cross-checking: the real outlet if known, so two searches finding one outlet's story count once
            skey = "pub:" + publisher.lower() if publisher else sid
            cands.append({**it, **tag, "title": title, "publisher": publisher, "skey": skey, "source_id": sid, "pub": pub})
    cands.sort(key=lambda c: c["pub"], reverse=True)
    seen_n, capped = {}, []
    for c in cands:          # no single outlet or search can crowd out the rest
        seen_n[c["source_id"]] = seen_n.get(c["source_id"], 0) + 1
        if seen_n[c["source_id"]] <= per_source:
            capped.append(c)
    cands = capped
    clusters = []
    for c in cands:
        for cl in clusters:
            if same_story(cl["title"], c["title"]):
                cl["sources"].setdefault(c["skey"], c.get("publisher") or sources.get(c["source_id"], {}).get("name", c["source_id"]))
                break
        else:
            c["sources"] = {c["skey"]: c.get("publisher") or sources.get(c["source_id"], {}).get("name", c["source_id"])}
            clusters.append(c)
    default = {"type": "aggregator", "name": "Unrated source", "scores": {"primary": 5, "independent": 5, "transparent": 5, "timely": 5}, "reasons": {}}
    items, by_topic = [], {}
    for c in clusters[:cap]:
        src = dict(sources.get(c["source_id"], default))
        if _is_opinion(c["link"]):
            src["type"] = "opinion"
        reported = len(c["sources"])
        ts = trust_score(src, True if reported >= 2 else None)
        if reported >= 2:
            own = c["skey"]
            others = sorted(name for k, name in c["sources"].items() if k != own)
            ts["reasons"] = [r for r in ts["reasons"] if "cross-checked" not in r]
            also = others
        else:
            also = []
        items.append({"title": c["title"], "publisher": c["publisher"], "link": c["link"], "source": src.get("name", c["source_id"]),
                      "source_id": c["source_id"], "published": c["published"], "topics": c["topics"],
                      "tickers": c["tickers"], "tone": c["tone"], "reported_by": reported, "also": also,
                      "trust": {"score": ts["score"], "reasons": ts["reasons"], "source": src.get("name", c["source_id"])}})
        for t in c["topics"]:
            by_topic[t] = by_topic.get(t, 0) + 1
    return {"updated_utc": now.isoformat(), "items": items, "plan": plan_news(sorted(week, key=lambda c: c["published"], reverse=True), sources), "by_topic": by_topic, "topic_labels": {**{k: v["label"] for k, v in rules["topics"].items()}, "fund_change": "Changes to your funds"}, "failed": failed}


def http_get(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (etf-dashboard news reader)"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read(MAX_BYTES + 1)


def refresh(out_path, feeds, sources, rules, etfs, now, get=http_get):
    """Fetch every feed; one failing feed never stops the rest. If all fail, keep the previous file."""
    raw = {}
    for f in feeds:
        try:
            data = get(f["url"])
            if len(data) > MAX_BYTES:
                raise ValueError("feed too large: would be truncated")
            raw[f["id"]] = parse_feed(data)
        except Exception:
            raw[f["id"]] = None
    if all(v is None for v in raw.values()):
        return None
    news = build_news(raw, sources, rules, etfs, now)
    with open(out_path, "w") as fh:
        json.dump(news, fh, separators=(",", ":"))
    return news
