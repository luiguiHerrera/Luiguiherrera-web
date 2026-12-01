"""Offline, synthetic fail-closed tests of the mixed-rights provider schema."""
import copy
import importlib.util
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("etfiq", Path(__file__).with_name("portfolio-fragility-etfiq-pack.py"))
pack = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pack)


class SourceContractTests(unittest.TestCase):
    def setUp(self):
        self.grid = pack.sessions()
        self.page = b"<dl><dt>ISIN</dt><dd>US78463V1070</dd><dt>CUSIP</dt><dd>78463V107</dd></dl>"
        self.data = {
            "schemaVersion": 1, "ticker": "GLD", "name": pack.LISTINGS["GLD"][2],
            "cite": {"publisher": "ETFIQ", "page": "https://etfiq.com/funds/gld", "license": pack.LICENSE,
                     "as_of": str(pack.END), "class": "mixed", "etfiq_fields": ["tri","checks"], "vendor_fields": ["close"]},
            "triBasis": pack.TRI_BASIS, "closeBasis":"split adjusted to today's share basis, in dollars",
            "source": {"tri": "ETFIQ"}, "asOf": str(pack.END), "first": self.grid[0], "last": self.grid[-1],
            "dates": self.grid, "tri": [110.125]*len(self.grid), "close": [98765]*len(self.grid),
            "count": len(self.grid), "checks":{"issuerCloses":None,"vendorAdjusted":{"dividends":0,"missing":0,"differs":0}},
        }

    def extract(self, data, page=None):
        return pack.extract("GLD", json.dumps(data).encode(), self.page if page is None else page, self.grid)

    def test_rights_identity_basis_and_vintage_fail_closed(self):
        for path, value in [(("cite","etfiq_fields"),["checks"]), (("cite","vendor_fields"),["tri","close"]),
                            (("cite","license"),"unknown"), (("ticker",),"NOT-GLD"), (("schemaVersion",),2),
                            (("source","tri"),"price vendor"), (("triBasis",),"split-adjusted close"),
                            (("asOf",),"2026-12-01"), (("closeBasis",),"in euros")]:
            with self.subTest(path=path):
                data = copy.deepcopy(self.data)
                target = data if len(path)==1 else data[path[0]]
                target[path[-1]] = value
                with self.assertRaises(ValueError):
                    self.extract(data)
        with self.assertRaises(ValueError):
            self.extract(self.data,self.page.replace(b"US78463V1070",b"US0000000000"))

    def test_session_and_level_checks(self):
        self.assertIn("2026-11-27", self.grid)  # early close
        self.assertNotIn("2025-01-09", self.grid)
        for replacement in ["2025-01-09", self.grid[2], "2026-12-04"]:
            data = copy.deepcopy(self.data)
            data["dates"][1] = replacement
            with self.assertRaises(ValueError):
                self.extract(data)
        for value in [0,-1,None,False,float("inf")]:
            data = copy.deepcopy(self.data)
            data["tri"][8] = value
            with self.assertRaises(ValueError):
                self.extract(data)

    def test_output_is_allowlisted_and_exceptions_survive(self):
        clean = self.extract(self.data)
        self.assertEqual(clean["limitations"], [])
        self.assertNotIn("98765", json.dumps(clean))
        self.assertEqual(set(clean),{"ticker","isin","mic","currency","attribution","upstreamSha256","identityPageSha256","quality","limitations","tri"})
        self.data["checks"]["issuerCloses"] = {"compared":12,"agree":11}
        self.data["checks"]["vendorAdjusted"]["differs"] = 1
        self.assertEqual(self.extract(self.data)["limitations"],["DISTRIBUTION_CHECK_UNRESOLVED","ISSUER_CLOSE_CHECK_UNRESOLVED"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
