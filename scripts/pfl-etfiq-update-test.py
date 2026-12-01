"""Offline updates use synthetic market levels only. All publishing paths remain read-only."""
from datetime import date, datetime, timezone
import importlib.util
import json
from io import BytesIO
from zipfile import ZipFile
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("update", Path(__file__).with_name("pfl-etfiq-update.py"))
update = importlib.util.module_from_spec(spec)
spec.loader.exec_module(update)
source = update.source


class MaintenanceTests(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.work = Path(temporary.name)
        self.mapping = update.encode([{"data":[{"ticker":s, "figi":figi, "securityType":"ETP"}]}
                                      for s,figi in update.FIGIS.items()])
        self.moment = datetime(2026, 12, 2, 9, tzinfo=timezone.utc)
        self.original = self.make_sources(source.END)
        self.release = json.loads(update.PIN.read_bytes())
        self.base = {"edition":str(source.END), "dates":source.sessions(), "series":self.original}
        self.make_sources(date(2026, 12, 1))

    def make_sources(self, end):
        grid = update.expected_grid(end)
        records = []
        for s,(isin,_,name) in source.LISTINGS.items():
            raw = {"ticker":s, "schemaVersion":1, "name":name, "asOf":str(end), "last":str(end), "first":grid[0],
                   "dates":grid, "count":len(grid), "source":{"tri":"ETFIQ"}, "tri":[100+i/10 for i in range(len(grid))],
                   "triBasis":source.TRI_BASIS, "closeBasis":"market close in dollars",
                   "cite":{"as_of":str(end), "publisher":"ETFIQ", "page":"https://etfiq.com/funds/"+s.lower(),
                           "license":source.LICENSE, "class":"mixed", "etfiq_fields":["tri","checks"], "vendor_fields":["close"]},
                   "checks":{"issuerCloses":{"compared":28, "agree":27 if s == "QQQ" else 28},
                             "vendorAdjusted":{"dividends":0, "missing":0, "differs":0}}}
            raw = update.encode(raw)
            page = f"<dt>ISIN</dt><dd>{isin}</dd><dt>CUSIP</dt><dd>{isin[2:-1]}</dd>".encode()
            (self.work / (s + ".json")).write_bytes(raw)
            (self.work / (s + "-listing.html")).write_bytes(page)
            records.append(source.extract(s,raw,page,grid,end=end))
        return records

    def change(self, symbol, mutation):
        path = self.work / (symbol + ".json")
        d = json.loads(path.read_bytes())
        mutation(d)
        path.write_bytes(update.encode(d))

    def stage(self):
        # The legal gate is tested separately; use only synthetic market data here.
        with patch.object(update, "verify_rights"):
            return update.stage(self.work, self.release, self.base, self.moment, self.mapping, {})

    def test_candidate_keeps_release_and_pins_exact_bytes(self):
        previous_pin = update.PIN.read_bytes()
        files = self.stage()
        manifest = json.loads(files["etfiq-release.json"])
        self.assertEqual(update.sha(files["etfiq-tri-2026-12-01.json"]), manifest["sha256"])
        self.assertEqual(manifest["sessions"], 732)
        report = json.loads(files["receipt.json"])
        self.assertEqual(report["status"], "CANDIDATE")
        self.assertEqual(report["previousSessionsComparedPerInstrument"],731)
        self.assertEqual(set(report["sourceSha256"]),set(source.LISTINGS))
        self.assertIn("2026-11-27",report["earlyCloses"])
        self.assertEqual(update.PIN.read_bytes(), previous_pin)
        self.change("QQQ", lambda d: d["checks"]["issuerCloses"].update(agree=28))
        pack = json.loads(self.stage()["etfiq-tri-2026-12-01.json"])
        self.assertIn("INDEPENDENT_ISSUER_REVIEW_PENDING",next(r for r in pack["series"] if r["ticker"]=="QQQ")["limitations"])

    def test_same_vintage_keeps_release(self):
        self.make_sources(source.END)
        self.moment = datetime(2026, 12, 1, 15, tzinfo=timezone.utc)
        files = self.stage()
        self.assertEqual(set(files),{"receipt.json"})
        self.assertEqual(json.loads(files["receipt.json"])["status"],"UNCHANGED")
        self.change("GLD",lambda d:d.update(newUnreviewedField="revision"))
        with self.assertRaisesRegex(ValueError,"Source revision"):
            self.stage()

    def test_failures_have_no_partial_output(self):
        changes = [
            (lambda d: d["tri"].__setitem__(1,999), "Prior TRI revision"),
            (lambda d: d["tri"].__setitem__(-1,0), "TRI levels"),
            (lambda d: d["dates"].__setitem__(-1,d["dates"][-2]), "source dates"),
            (lambda d: d["tri"].pop(), "source dates"),
            (lambda d: d["checks"]["vendorAdjusted"].update(missing=1), "New unresolved"),
            (lambda d: d["checks"]["issuerCloses"].update(agree=0), "New unresolved"),
            (lambda d: d["cite"]["vendor_fields"].append("tri"), "field rights"),
            (lambda d: d.update(asOf="2026-11-30"), "edition"),
        ]
        for change, message in changes:
            with self.subTest(message=message):
                self.make_sources(date(2026, 12, 1))
                self.change("GLD",change)
                with self.assertRaisesRegex(ValueError,message):
                    self.stage()
        self.make_sources(date(2026,12,1))
        self.change("SPY", lambda d:d["checks"]["vendorAdjusted"].update(differs=2))
        with self.assertRaisesRegex(ValueError,"issuer distribution workbook"):
            self.stage()
        out = self.work / "new-edition"
        with patch.object(update,"request",side_effect=OSError("download failed")):
            with self.assertRaises(OSError):
                update.run(out)
        self.assertFalse(out.exists())

    def test_wrong_venue_and_changed_legal_or_rate_policy(self):
        d = json.loads(self.mapping)
        d[0]["data"][0]["figi"] = d[1]["data"][0]["figi"]
        with self.assertRaisesRegex(ValueError,"identity"):
            update.verify_mappings(update.encode(d))
        d[0]["data"] = []
        with self.assertRaisesRegex(ValueError,"Ambiguous"):
            update.verify_mappings(update.encode(d))
        pages = {k:b'<main >Fixed text<section id="s-questions"' for k in ("terms","license")}
        pages["data"]=b"<p>Fair use changed</p>"
        with self.assertRaisesRegex(ValueError,"legal text"):
            update.verify_rights(pages)
        with patch.object(update,"LEGAL_HASH",{k:update.sha(b"Fixed text") for k in ("terms","license")}):
            with self.assertRaisesRegex(ValueError,"limits"):
                update.verify_rights(pages)

    def test_stale_distribution_and_scope_evidence_do_not_extend_spy(self):
        def workbook():
            fields = {"B":"TICKER","C":"CUSIP","D":"EX-DATE","G":"DIVIDEND ($)","H":"SHORT TERM CAPITAL GAIN ($)","I":"LONG TERM CAPITAL GAIN ($)"}
            data = {"B":"SPY","C":"78462F103","D":"09/18/2026","G":"1.0","H":"0","I":"0"}
            ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
            table = ""
            for number,row in enumerate([fields,data],1):
                table += "<row>" + "".join(f'<c r="{k}{number}"><v>{v}</v></c>' for k,v in row.items()) + "</row>"
            buf = BytesIO()
            with ZipFile(buf,"w") as archive:
                archive.writestr("xl/sharedStrings.xml",f'<sst {ns}/>')
                archive.writestr("xl/worksheets/sheet1.xml",f'<worksheet {ns}><sheetData>{table}</sheetData></worksheet>')
            return buf.getvalue()
        with self.assertRaisesRegex(ValueError,"does not establish"):
            update.spy.distribution_schedule(workbook(),"2026-12-01",require_horizon=True)
        dates = ["2024-01-02","2026-12-01"]
        record = {"upstreamSha256":"a"*64}
        receipt = {"protocol":"SPY_ETFIQ_TRI_ISSUER_EX_DATE_REVIEW/1",
                   "scope":{"start":dates[0],"end":dates[-1],"valuations":2},
                   "days_tested":1,"dates_outside_endpoint_rounding":[],
                   "sources":{"tri_sha256":"a"*64,"issuer_cusip":"78462F103","issuer_sha256":"b"*64},
                   "issuer_evidence_through":"2026-11-30"}
        with self.assertRaisesRegex(ValueError,"stale SPY"):
            update.bind_review(record,dates,update.encode(receipt))
        receipt["issuer_evidence_through"] = dates[-1]
        update.bind_review(record,dates,update.encode(receipt))
        self.assertEqual(record["windowReview"]["sha256"],update.sha(update.encode(receipt)))
        receipt["dates_outside_endpoint_rounding"] = [dates[-1]]
        with self.assertRaisesRegex(ValueError,"does not cover"):
            update.bind_review(record,dates,update.encode(receipt))

    def test_calendar_and_market_close(self):
        grid = update.expected_grid(date(2027,12,31))
        for closed in ("2025-01-09","2026-12-25","2027-06-18","2027-12-24"):
            self.assertNotIn(closed,grid)
        for early in ("2026-11-27","2026-12-24","2027-11-26"):
            self.assertIn(early,grid)
        with self.assertRaisesRegex(ValueError,"calendar horizon"):
            update.expected_grid(date(2028,1,1))
        with self.assertRaisesRegex(ValueError,"incomplete session"):
            update.verify_vintage(date(2026,11,27), datetime(2026,11,27,17,59,tzinfo=timezone.utc))
        update.verify_vintage(date(2026,11,27), datetime(2026,11,27,18,0,tzinfo=timezone.utc))
        with self.assertRaisesRegex(ValueError,"Stale source"):
            update.verify_vintage(date(2026,11,27),self.moment)


if __name__ == "__main__":
    unittest.main(verbosity=2)
