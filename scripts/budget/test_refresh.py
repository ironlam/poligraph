import json
import unittest
from unittest.mock import patch

import refresh


class ExpenseImportTest(unittest.TestCase):
    def read_rows(self, source):
        with patch.object(refresh, "read", return_value=json.dumps(source).encode()):
            return refresh.expenses("44109", "Nantes", "data.nantesmetropole.fr", "fixture")["rows"]

    def test_partial_dates_and_note_count(self):
        rows = [
            dict(jours=None, mois="Juillet-Aout", nom="Nom A", objet="Mission", destination=None, total=38.33, etat_de_frais=None),
            dict(jours="Répartie sur l’année", mois="Répartie sur l’année", nom="Nom B", objet="Mission", destination=None, total=22, etat_de_frais=0),
        ]
        result = self.read_rows(rows)
        self.assertEqual(self.read_rows(list(reversed(rows))), result)
        by_name = {r["official"]: r for r in result}
        self.assertEqual(by_name["Nom A"]["date"], "Juillet-Aout 2024")
        self.assertIsNone(by_name["Nom A"]["noteAmount"])
        self.assertEqual(by_name["Nom B"]["date"], "Répartie sur l’année 2024")
        self.assertEqual(by_name["Nom B"]["noteAmount"], 0)

    def test_municipal_accounts_preserve_missing_rows_and_explicit_zero(self):
        def ledger(url):
            from urllib.parse import unquote_plus
            sirens = [s for s in ("211300553", "217500016", "929939411")
                      if s in unquote_plus(url)]
            rows = [dict(siren=s, compte="65312", obnetdeb=0, exer="2025") for s in sirens]
            return json.dumps(dict(total_count=len(rows), results=rows)).encode()
        with patch.object(refresh, "read", side_effect=ledger):
            edition = refresh.municipal_fees(2026)
        paris = next(row for row in edition["rows"] if row["code"] == "75056")
        self.assertEqual(paris["mission"], 0)
        self.assertIsNone(paris["representation"])

    def test_rejects_truncated_municipal_balances(self):
        with patch.object(refresh, "read", return_value=b'{"total_count": 1, "results": []}'):
            with self.assertRaises(ValueError):
                refresh.municipal_fees(2026)

    def test_requires_matching_annex_for_discovered_exercise(self):
        catalogue = [{"title": "Résultats (PLRG) 2027", "resources": []}]
        with patch.object(refresh, "ministry_catalogue", return_value=catalogue):
            with self.assertRaises(ValueError):
                refresh.discover_exercise(2027)


if __name__ == "__main__":
    unittest.main()
