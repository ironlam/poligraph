import unittest
from unittest.mock import patch
from decimal import Decimal
from payment_delays import budgets, compare


class PaymentDelaysTest(unittest.TestCase):
    def test_strict_threshold_same_budget_and_missing_year(self):
        def row(value, name):
            return Decimal(value), name, "SOMME"
        before = {"a": row("60", "A"), "b": row("60.01", "B"), "c": row("99", "C")}
        after = {"a": row("150", "A"), "b": row("130", "Renommée -"), "d": row("199", "D")}
        result = compare(before, after, 2025)
        self.assertEqual((result["matched"], result["beforeCount"], result["afterCount"]), (2, 3, 3))
        self.assertEqual(result["rows"], [dict(siret="b", name="Renommée", department="SOMME", before=60.01, after=130)])
        self.assertEqual(compare({"a": before["a"]}, {"a": after["a"]}, 2025)["rows"], [])

    def test_duplicate_in_source_stops_publication(self):
        row = dict(code_insee="21800001600012", dgp_annuel_moyen="62.15",
                   libelle_budget_collectivite="Ville", libelle_departement_bc="SOMME")
        with patch("payment_delays.export", return_value=[row, row]) as source:
            with self.assertRaisesRegex(ValueError, "Ambiguous"):
                budgets(None, 2025)
            self.assertIn('type_bc="BP"', source.call_args.kwargs["where"])
