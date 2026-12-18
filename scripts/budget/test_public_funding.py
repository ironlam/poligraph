import json
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import public_funding as funding
from report import coverage, report


class FundingTests(unittest.TestCase):
    def test_siren_and_signed_aggregate_before_rounding(self):
        rows = [("54204248600013", "Bayard", "10.005"), ("542042486", "Bayard", "-0.002"),
                ("316344233", "Autre", "100"), ("NR", "Inconnu", "10")]
        result = funding.ranked(rows, 2025, "source", lambda k: k, lambda k: k == "542042486")
        self.assertEqual((result["records"], result["unlinked"]), (3, 1))
        self.assertEqual(result["rows"][0]["amount"], 1000)
        self.assertEqual(result["rows"][0]["entries"], 2)
        self.assertEqual(result, funding.ranked(reversed(rows), 2025, "source", lambda k: k, lambda k: k == "542042486"))

    def test_minimis_grantor_instrument_country_and_year(self):
        row = dict(instrument_aide="Subvention directe", pays_beneficiaire="France",
                   autorite="Ministère de la Culture", operateur="Région Bretagne",
                   identifiant_beneficiaire="542042486", nom_beneficiaire="Éditeur",
                   montant_esb="11", date_octroi="2026-01-02")
        records = [row, {**row, "autorite": "Région Bretagne"}, {**row, "instrument_aide": "Prêt"},
                   {**row, "pays_beneficiaire": "Italie"}, {**row, "date_octroi": "2027-01-01"}]
        with patch.object(funding, "export", return_value=records):
            result = funding.small_grants(None, lambda _: True)
        self.assertEqual([r["year"] for r in result], [2026, 2027])
        for r in result:
            self.assertEqual((r["records"], r["rows"][0]["amount"]), (1, 1100))
            where = parse_qs(urlsplit(r["rows"][0]["source"]).query)["where"][0]
            self.assertIn(f"{r['year']}-01-01", where)
            self.assertIn('autorite in', where)

    def test_commercial_form_requires_exact_identity(self):
        def check(siren, form):
            data = {"results": [{"siren": siren, "nature_juridique": form}]}
            return funding.commercial_form(lambda _: json.dumps(data))("542042486")
        with patch.object(funding.time, "sleep"):
            self.assertTrue(check("542042486", "5710"))
            for code in ["9220", "1000", "5515"]:
                self.assertFalse(check("542042486", code))
            self.assertFalse(check("316344233", "5710"))

    def test_report_compares_same_period_and_preserves_zero(self):
        prev = {"asOf": "2026-01-01", "years": [], "expenses": [],
                "debt": {"source": "debt", "quarters": [{"period": "2025-Q3"}]},
                "municipalFees": {"year": 2025, "rows": [{"mission": 0, "source": "city"}]}}
        current = {**prev, "municipalFees": {"year": 2026, "rows": [{"mission": None, "source": "city"}]}}
        self.assertEqual(coverage(prev)[("Frais des grandes villes", "2025", "budgets avec frais de mission")][0], 1)
        out = report(prev, current, "2026-10-01")
        self.assertIn("retiré", out)
        self.assertIn("nouveau", out)
