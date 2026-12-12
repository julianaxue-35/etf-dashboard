import datetime as dt, json, pathlib
from etf import digest as D
from etf.news import holding_names, tag_item, with_holding_names

ROOT = pathlib.Path(__file__).resolve().parent.parent
FIX = ROOT / "tests/fixtures"
CASH = (FIX / "rba_cash_rate.html").read_text()
CPI = (FIX / "abs_cpi.html").read_text()
cfg = lambda n: json.loads((ROOT / f"config/{n}.json").read_text())
ETFS, RULES, SOURCES = cfg("etfs"), cfg("news_rules"), cfg("sources")
SAT = dt.datetime(2026, 12, 11, 22)          # Saturday 12 Dec in Melbourne


def build(now=SAT, plan=(), cash=CASH, cpi=CPI, news_ok=True):
    return D.build(list(plan), cash, cpi, ETFS, SOURCES, now, news_ok=news_ok)


def test_reads_the_cash_rate_decision_and_the_cpi_figure():
    assert D.parse_cash_rate(CASH)[0] == {"date": dt.date(2026, 12, 9), "change": 0.0, "target": 4.85, "link": "https://www.rba.gov.au/media-releases/2026/mr-26-33.html"}
    c = D.parse_cpi(CPI)
    assert (c["period"], c["released"], c["cpi"], c["trimmed"]) == ("October 2026", dt.date(2026, 11, 25), 4.9, 3.8)


def test_only_this_weeks_official_releases_are_listed():
    official = build()["official"]
    assert [x["title"] for x in official] == ["RBA held the cash rate target at 4.85% (effective 9 Dec 2026)"]
    assert official[0]["trust"]["score"] >= 80
    nov = build(dt.datetime(2026, 11, 27, 22))["official"]
    assert [x["title"] for x in nov] == ["Inflation: CPI rose 4.9% in the 12 months to October 2026 (trimmed mean 3.8%)"]
    assert build(dt.datetime(2026, 11, 6, 22))["official"][0]["title"].startswith("RBA raised the cash rate target by 0.25 points to 4.85%")


def test_a_source_that_cannot_be_read_is_reported_not_called_quiet():
    d = build(cash="<html>changed</html>", cpi=None, news_ok=False)
    assert d["official"] == [] and d["errors"] == ["RBA cash rate", "ABS CPI", "fund news"]


def test_fund_changes_are_grouped_newest_first_at_most_five_per_fund():
    def s(n, day, tickers=("A200",)):
        return {"title": f"A200 fee story {n}", "link": "https://example.com/x", "publisher": "P", "published": f"2026-12-{day:02d}T00:00:00+00:00",
                "topics": ["fund_change"], "tickers": list(tickers), "score": 40}
    d = build(plan=[s(1, 6), s(2, 7), s(3, 8), s(4, 9), s(5, 10), s(6, 11), s(7, 1), s(8, 11, ("VHY",))])
    funds = {f["ticker"]: [x["title"][-1] for x in f["items"]] for f in d["funds"]}
    assert funds == {"A200": ["6", "5", "4", "3", "2"], "VHY": ["8"]}


COMMON_WORDS = ["Origin of the global sell-off is still unclear",
                "Genesis of the market crash: what happened on Wall Street",
                "Evolution of AI spending triggers tech sell-off",
                "Macquarie Island research hit by funding sell-off"]
PAST_MISTAGS = ["Trump blames Fed for steep stock market sell-off, calls Fed interest rate policy 'insane'",
                "US Stock Index Futures Drop as AI Selloff Extends Into Friday",
                "European stock market open: The selloff deepens as risk aversion continues to grip markets",
                "Japan's Nikkei Stock Average Falls More Than 1,000 Points at One Stage as AI, Semiconductor Shares Sold",
                "Federal Reserve issues FOMC statement"]
AU = {"A200", "VHY", "HYLD", "MVR"}


def rules():
    return with_holding_names(RULES, json.loads((ROOT / "data/holdings.json").read_text()), ETFS)


def test_common_words_and_past_mistags_never_reach_australian_funds():
    for title in COMMON_WORDS + PAST_MISTAGS:
        for source in ("google_market", "guardian", "fed"):
            assert not AU & set(tag_item(title, rules(), ETFS, source_id=source)["tickers"]), title


def test_full_company_names_and_asx_codes_still_count():
    for title in ["Origin Energy shares sell-off deepens", "ORG leads the sell-off", "Genesis Minerals caught in sell-off",
                  "Evolution Mining slides in sell-off", "BHP sell-off drags miners", "Telstra caught in global sell-off"]:
        assert "A200" in tag_item(title, rules(), ETFS, source_id="google_market")["tickers"], title


def test_names_taken_from_fund_data_are_never_a_single_common_word():
    h = {"MVR": {"top": [{"name": "Origin Ltd"}, {"name": "Evolution Mining Ltd"}, {"name": "South32 Ltd"}, {"name": "Genesis Ltd"}]}}
    assert holding_names(h, ETFS) == ["Evolution Mining", "South32"]
