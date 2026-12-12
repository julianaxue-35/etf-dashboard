"""Australian funds are only tagged when the headline shows an Australian link.
Uses the live config and real headlines that were previously mis-tagged to A200."""
import json, pathlib
import pytest
from etf.news import tag_item

ROOT = pathlib.Path(__file__).resolve().parent.parent
RULES = json.loads((ROOT / "config/news_rules.json").read_text())
ETFS = json.loads((ROOT / "config/etfs.json").read_text())
AU = {"A200", "VHY", "HYLD", "MVR"}

@pytest.mark.parametrize("title", [
    "History Shows: Since 1946, 8 of 13 S&P 500 Bear Markets Also Had Recessions. Here's Why the Recent Stock Market Correction Might Not Be That Bad.",
    "The S&P 500 is in a correction. Bear markets and recessions don't always follow",
    "Trump blames Fed for steep stock market sell-off, calls Fed interest rate policy 'insane'",
    "Global markets plunge amid sticky US inflation fueling further rate hikes, tech selloff",
    "Cryptocurrency-related stocks plunge collectively in pre-market trading; Strategy (MSTR.US) drops over 17%",
    "A selloff, a POTUS, or a recession: What really made Nvidia bring Jensen Huang back as CEO?",
    "Reserve Bank of New Zealand lifts cash rate as inflation bites",
    "Oil price plunge rattles stock markets",
])
def test_overseas_stories_are_not_tagged_to_australian_funds(title):
    assert not AU & set(tag_item(title, RULES, ETFS)["tickers"])

def test_overseas_recession_is_not_labelled_australian_market():
    t = tag_item("The S&P 500 is in a correction. Bear markets and recessions don't always follow", RULES, ETFS)
    assert "au_market" not in t["topics"] and "selloff" in t["topics"]

@pytest.mark.parametrize("title,ticker", [
    ("ASX falls as Wall Street tumbles", "A200"),
    ("Australian unemployment rises as sharemarket slumps", "A200"),
    ("RBA rate hike sparks sell-off", "A200"),
    ("CBA half-year dividends beat market forecasts", "VHY"),
    ("Telstra lifts franking as shares rally", "HYLD"),
    ("BHP shares slide as iron ore slumps", "MVR"),
    ("Santos shares jump on oil price surge", "MVR"),
])
def test_australian_stories_are_tagged(title, ticker):
    assert ticker in tag_item(title, RULES, ETFS)["tickers"]

def test_rba_own_releases_count_as_mentioning_the_rba():
    title = "Statement by the Monetary Policy Board: Monetary Policy Decision"
    assert "A200" in tag_item(title, RULES, ETFS, source_id="rba")["tickers"]
    assert "A200" not in tag_item(title, RULES, ETFS, source_id="fed")["tickers"]

@pytest.mark.parametrize("title,ticker", [
    ("Microsoft shares rally on earnings", "BGBL"),
    ("Federal Reserve signals rate cut", "BGBL"),
    ("Tencent and Alibaba shares surge", "ASIA"),
    ("SK Hynix earnings lift Korea market", "ASIA"),
    ("Toll road operator warns investors on traffic", "TOLL"),
    ("Iron ore price slides, investors wary", "MVR") ,
])
def test_new_fund_keywords(title, ticker):
    got = set(tag_item(title, RULES, ETFS)["tickers"])
    if ticker == "MVR":                       # Australian fund: needs an Australian link too
        assert "MVR" not in got
        got = set(tag_item("Iron ore price slides, ASX investors wary", RULES, ETFS)["tickers"])
    assert ticker in got

def test_toll_is_tagged_like_ifra():
    for topic in RULES["topics"].values():
        assert ("IFRA" in topic.get("tickers", [])) == ("TOLL" in topic.get("tickers", []))
