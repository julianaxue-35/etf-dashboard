"""The weekly digest: changes to my funds, the RBA cash rate decision and the ABS CPI figure. Official
releases only for rates and inflation, no commentary. Public information only."""
from __future__ import annotations
import datetime as dt
import html
import json
import re
import urllib.request
from zoneinfo import ZoneInfo

from etf.trust import trust_score

RBA_URL = "https://www.rba.gov.au/statistics/cash-rate/"
ABS_URL = "https://www.abs.gov.au/statistics/economy/price-indexes-and-inflation/consumer-price-index-australia/latest-release"
PER_FUND = 5


def _text(page):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", page or "")))


def parse_cash_rate(page):
    """Decisions, newest first: effective date, change (points), target (%), statement link."""
    out = []
    for row in re.findall(r"<tr>(.*?)</tr>", page or "", re.S):
        m = re.search(r'<th scope="row">\s*([^<]+?)\s*</th>\s*<td>\s*([+-]?[\d.]+)\s*</td>\s*<td>\s*([\d.]+)\s*</td>', row)
        if not m:
            continue
        link = re.search(r'href="([^"]+\.html)"[^>]*>\s*Statement', row)
        out.append({"date": dt.datetime.strptime(m.group(1).replace("Sept ", "Sep "), "%d %b %Y").date(), "change": float(m.group(2)),
                    "target": float(m.group(3)), "link": ("https://www.rba.gov.au" + link.group(1)) if link else RBA_URL})
    return out


def parse_cpi(page):
    text = _text(page)
    period = re.search(r"Consumer Price Index, Australia, (\w+ \d{4})", text)
    released = re.search(r"Released\s*(\d{2}/\d{2}/\d{4})", text)
    cpi = re.search(r"The Consumer Price Index \(CPI\) (rose|fell) ([\d.]+)%", text)
    trimmed = re.search(r"Trimmed mean inflation was (-?[\d.]+)%", text)
    if not (period and released and cpi):
        return None
    return {"period": period.group(1), "released": dt.datetime.strptime(released.group(1), "%d/%m/%Y").date(),
            "cpi": float(cpi.group(2)) * (-1 if cpi.group(1) == "fell" else 1), "trimmed": float(trimmed.group(1)) if trimmed else None}


def _trust(sources, key):
    s = sources[key]
    t = trust_score(s, None)
    return {"score": t["score"], "reasons": t["reasons"], "source": s["name"]}


def build(plan, cash_page, cpi_page, etfs, sources, now, news_ok=True):
    """`now` is UTC. Each release appears in exactly one weekly run."""
    today = now.replace(tzinfo=dt.timezone.utc).astimezone(ZoneInfo("Australia/Melbourne")).date()
    this_week = lambda day: 0 <= (today - day).days <= 6
    official, errors = [], []

    cash = parse_cash_rate(cash_page)
    if not cash:
        errors.append("RBA cash rate")
    elif any(this_week(d["date"]) for d in cash):
        d = next(d for d in cash if this_week(d["date"]))
        verb = f"held the cash rate target at {d['target']:.2f}%" if d["change"] == 0 else \
            f"{'raised' if d['change'] > 0 else 'cut'} the cash rate target by {abs(d['change']):.2f} points to {d['target']:.2f}%"
        official.append({"title": f"RBA {verb} (effective {d['date'].day} {d['date']:%b %Y})", "link": d["link"],
                         "publisher": "Reserve Bank of Australia", "date": d["date"].isoformat(), "trust": _trust(sources, "rba")})
    cpi = parse_cpi(cpi_page)
    if not cpi:
        errors.append("ABS CPI")
    elif this_week(cpi["released"]):
        trimmed = f" (trimmed mean {cpi['trimmed']:.1f}%)" if cpi["trimmed"] is not None else ""
        verb = "rose" if cpi["cpi"] >= 0 else "fell"
        official.append({"title": f"Inflation: CPI {verb} {abs(cpi['cpi']):.1f}% in the 12 months to {cpi['period']}{trimmed}", "link": ABS_URL,
                         "publisher": "Australian Bureau of Statistics", "date": cpi["released"].isoformat(), "trust": _trust(sources, "abs")})
    if not news_ok:
        errors.append("fund news")

    week = [p for p in plan if "fund_change" in p["topics"]
            and 0 <= (now - dt.datetime.fromisoformat(p["published"]).replace(tzinfo=None)).total_seconds() <= 7 * 86400]
    week.sort(key=lambda p: p["published"], reverse=True)
    funds = []
    for e in etfs:
        if not e.get("role"):
            continue
        items = [{"title": p["title"], "link": p["link"], "publisher": p["publisher"], "date": p["published"][:10],
                  "trust": {"score": p["score"], "reasons": p.get("reasons", []), "source": p["publisher"]}}
                 for p in week if e["ticker"] in p.get("tickers", [])][:PER_FUND]
        if items:
            funds.append({"ticker": e["ticker"], "items": items})
    return {"updated_utc": now.isoformat(), "official": official[:3], "funds": funds, "errors": errors}


def _get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (etf-dashboard news reader)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read(3_000_000).decode("utf-8", "replace")


def refresh(out_path, news_path, etfs, sources, now, get=_get):
    def page(url):
        try:
            return get(url)
        except Exception:
            return None
    try:
        news = json.loads(news_path.read_text())
        news_ok = news.get("updated_utc") == now.isoformat() and "google_funds" not in news.get("failed", [])
    except Exception:
        news, news_ok = {}, False
    d = build(news.get("plan", []), page(RBA_URL), page(ABS_URL), etfs, sources, now, news_ok=news_ok)
    out_path.write_text(json.dumps(d, separators=(",", ":")))
