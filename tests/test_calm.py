import json, pathlib, datetime as dt
import pytest
from etf import metrics as M
from etf.news import tag_item

ROOT = pathlib.Path(__file__).resolve().parent.parent
RULES = json.loads((ROOT / "config/news_rules.json").read_text())
ETFS = json.loads((ROOT / "config/etfs.json").read_text())

def days(n, start=dt.date(2020, 1, 1)):
    return [(start + dt.timedelta(i)).isoformat() for i in range(n)]

def test_change_over_seven_days_uses_the_close_a_week_before():
    d = days(15)
    assert M.change_over_days(d, [100 + i for i in range(15)], 7) == pytest.approx(114 / 107 - 1)
    assert M.change_over_days(d[:5], [1, 2, 3, 4, 5], 7) is None

def test_largest_falls_reports_depth_dates_and_recovery():
    p = [100, 80, 101, 101, 60, 70, 110, 99, 120, 90]   # falls: -20% recovered, -41% recovered, -10%, -25% open
    f = M.largest_falls(days(10), p)
    assert [round(x["depth"], 3) for x in f] == [-0.406, -0.25, -0.2]
    assert f[0]["peak"] == "2020-01-04" and f[0]["trough"] == "2020-01-05" and f[0]["recovered"] == "2020-01-07"
    assert f[1]["recovered"] is None
    assert M.largest_falls(days(3), [100, 95, 101]) == []          # under 10% is not listed

def test_refresh_is_weekly_with_no_self_enable_step():
    y = (ROOT / ".github/workflows/refresh.yml").read_text()
    assert 'cron: "0 22 * * 5"' in y and "Saturday 9am AEDT" in y and "8am AEST" in y
    assert "actions: write" not in y and "/enable" not in y

def test_metrics_all_come_from_the_same_adjusted_closes(tmp_path):
    import fetch
    from etf.provider import FakeProvider
    d = days(2000)
    p = [100 * 1.0004 ** i for i in range(2000)]
    fetch.run(FakeProvider({"A200": (d, p)}), [e for e in ETFS if e["ticker"] == "A200"], tmp_path, dt.datetime(2025, 7, 1))
    m = json.loads((tmp_path / "metrics.json").read_text())["A200"]
    assert m["ret_7d"] == pytest.approx(p[-1] / p[-8] - 1) and m["falls"] == [] and m["first_date"] == d[0]
    for k in ("cagr_1y", "cagr_3y", "cagr_5y"):
        assert m[k] == pytest.approx(1.0004 ** 365.25 - 1, rel=0.01)
    src = (ROOT / "etf/provider.py").read_text()
    assert "auto_adjust=True" in src

@pytest.mark.parametrize("title", [
    "Betashares cuts A200 management fee to 0.03%",
    "Vanguard announces index change for VHY",
    "VanEck to close MVR fund",
    "BGBL and another ETF to merge",
    "HYLD distribution moves from monthly to quarterly",
])
def test_fund_change_stories_are_always_collected(title):
    t = tag_item(title, RULES, ETFS)
    assert "fund_change" in t["topics"] and t["context"] and t["tickers"]

def test_hidden_funds_do_not_count_as_my_funds():
    assert "fund_change" not in tag_item("Vanguard cuts VAS fee", RULES, ETFS)["topics"]
