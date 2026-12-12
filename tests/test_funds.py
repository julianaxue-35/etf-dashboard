import json, pathlib, datetime as dt
from etf.provider import FakeProvider
import fetch

ROOT = pathlib.Path(__file__).resolve().parent.parent
ETFS = {e["ticker"]: e for e in json.loads((ROOT / "config/etfs.json").read_text())}

def test_my_eight_funds_have_type_and_role():
    roles = {t: e["role"] for t, e in ETFS.items() if e.get("role")}
    assert roles == {"A200": "core", "BGBL": "core", "VHY": "income", "IFRA": "income",
                     "ASIA": "high_risk", "HYLD": "watchlist", "TOLL": "watchlist", "MVR": "watchlist"}
    assert ETFS["IFRA"]["category"] == "infrastructure"
    assert {t: ETFS[t]["category"] for t in "BGBL VHY ASIA HYLD TOLL MVR".split()} == {
        "BGBL": "core", "VHY": "income", "ASIA": "tech", "HYLD": "income", "TOLL": "infrastructure", "MVR": "resources"}
    assert len(ETFS) == 23

def test_new_fund_fees_and_hedging():
    fees = {t: ETFS[t]["fee_pct"] for t in "BGBL VHY ASIA HYLD TOLL MVR".split()}
    assert fees == {"BGBL": 0.08, "VHY": 0.25, "ASIA": 0.67, "HYLD": 0.25, "TOLL": 0.14, "MVR": 0.35}
    assert ETFS["BGBL"]["hedged"] == "no" and ETFS["ASIA"]["hedged"] == "not_stated" and ETFS["TOLL"]["hedged"] == "yes"

def test_every_source_name_used_by_fetch_exists(tmp_path):
    days = [(dt.date(2025, 1, 1) + dt.timedelta(d)).isoformat() for d in range(400)]
    etfs = [ETFS[t] for t in ("HYLD", "VHY", "MVR", "BGBL")]
    p = FakeProvider({e["ticker"]: (days, [10 + i * 0.01 for i in range(400)]) for e in etfs})
    fetch.run(p, etfs, tmp_path, dt.datetime(2026, 2, 5))
    d = json.loads((tmp_path / "dividends.json").read_text())
    assert d["HYLD"]["franking"]["source"] == "Fund issuer's own website"          # not labelled an assumption
    assert d["VHY"]["franking"]["source"].startswith("MarketIndex")
    assert d["VHY"]["franking"]["label"] == "81–89% (recent payments, varies)"
    assert "your research" in d["MVR"]["franking"]["source"].lower()
    assert d["BGBL"]["franking"]["source"].startswith("Assumption")
    t = json.loads((tmp_path / "trust.json").read_text())
    assert t["VHY"]["facts"]["source"].startswith("Issuer PDS")
