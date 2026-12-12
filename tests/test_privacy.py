"""Personal holdings must never reach the repo."""
import datetime as dt, json, pathlib
import fetch
from etf.provider import FakeProvider

ROOT = pathlib.Path(__file__).resolve().parent.parent


def keys(o):
    if isinstance(o, dict):
        for k, v in o.items():
            yield k.lower()
            yield from keys(v)
    elif isinstance(o, list):
        for v in o:
            yield from keys(v)


def test_no_file_under_data_or_config_has_a_holdings_or_parcels_field():
    files = [f for d in ("data", "config") for f in (ROOT / d).rglob("*.json")]
    assert len(files) > 5
    for f in files:
        assert not {"holdings", "parcels"} & set(keys(json.loads(f.read_text()))), f


def test_no_backup_file_is_in_the_repo():
    for f in ROOT.rglob("*.json"):
        if ".venv" not in f.parts and "node_modules" not in f.parts:
            assert '"holdings-backup"' not in f.read_text(), f


class Raw(FakeProvider):
    def raw_close(self, ticker, on):
        return "2027-06-30", 123.45


def test_the_30_june_2027_price_is_saved_once_and_only_after_that_date(tmp_path):
    d = [(dt.date(2026, 1, 1) + dt.timedelta(days=i)).isoformat() for i in range(400)]
    etf = [e for e in json.loads((ROOT / "config/etfs.json").read_text()) if e["ticker"] == "A200"]
    p = Raw({"A200": (d, [50.0] * 400)})
    fetch.run(p, etf, tmp_path, dt.datetime(2027, 6, 30, 22))
    assert not (tmp_path / "cgt_prices.json").exists()
    fetch.run(p, etf, tmp_path, dt.datetime(2027, 7, 2, 22))
    p.raw_close = lambda *a: ("2027-06-30", 999.0)
    fetch.run(p, etf, tmp_path, dt.datetime(2027, 7, 9, 22))
    assert json.loads((tmp_path / "cgt_prices.json").read_text())["A200"] == {"date": "2027-06-30", "close": 123.45}
