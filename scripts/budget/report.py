"""Write a Markdown coverage report for one completed budget collection."""
import argparse
import json
import re
from html.parser import HTMLParser
from urllib.parse import urlencode, urljoin, urlsplit
from urllib.error import URLError

from public_funding import HOST, dataset
from datetime import datetime, timezone
from pathlib import Path


def coverage(snapshot):
    rows = {}
    def add(label, period, count, unit, source):
        rows[(label, str(period), unit)] = (count, source)

    for year in snapshot["years"]:
        add("Budget de l’État", year["year"], len(year["programmes"]), "programmes", year["source"])
    debt = snapshot["debt"]
    add("Dette publique", debt["quarters"][-1]["period"], len(debt["quarters"]), "trimestres", debt["source"])
    cities = snapshot["municipalFees"]
    add("Frais des grandes villes", cities["year"], sum(r["mission"] is not None for r in cities["rows"]),
        "budgets avec frais de mission", cities["rows"][0]["source"].split("/records?")[0])
    for r in snapshot["expenses"]:
        add(r["code"] + " · " + r["title"], "registre", len(r["rows"]), "lignes", r["source"])
    delays = snapshot.get("paymentDelays")
    if delays:
        period = f"{delays['year'] - 1}–{delays['year']}"
        add("Délais de paiement communaux", period, delays["matched"], "budgets appariés par SIRET", delays["source"])
        add("Délais de paiement communaux", period, len(delays["rows"]), "moyennes au-dessus de 60 jours les deux années", delays["source"])
    funding = snapshot.get("funding")
    if funding:
        for label, registers in [("Associations", [funding["associations"]]),
                                 ("Sociétés · de minimis", funding["companies"]), ("Éditeurs de presse", [funding["press"]])]:
            for r in registers:
                add(label, r["year"], r["records"], "lignes avec SIREN valide avant classement", r["source"])
                add(label, r["year"], r["unlinked"], "lignes sans SIREN valide", r["source"])
        for key, label in [("intermunicipal", "Intercommunalités"), ("departments", "Départements"), ("regions", "Régions"), ("operators", "Opérateurs de l’État")]:
            r = funding[key]
            add(label, r["year"], len(r["rows"]), "lignes comptables", r["source"])
    return rows


def report(previous, current, date):
    before, after = coverage(previous), coverage(current)
    lines = [f"# Collecte des données budgétaires du {date}", "",
             f"Édition des données au {current['asOf']}. " + ("Données identiques à la publication précédente." if current == previous else "Le contenu de la publication a changé."),
             "", "| Source | Période | Unité | Nombre | Évolution |", "| --- | --- | --- | ---: | ---: |"]
    for key in sorted(before.keys() | after.keys()):
        label, year, unit = key
        prior, source = before.get(key, (0, ""))
        count, source = after.get(key, (0, source))
        delta = "nouveau" if key not in before else "retiré" if key not in after else f"{count - prior:+d}"
        lines.append(f"| [{label}]({source}) | {year} | {unit} | {count} | {delta} |")
    lines += ["", "Les variations portent sur la couverture de chaque source. Une correction de montant peut laisser le nombre de lignes inchangé.",
              "Les archives et déclarations vérifiées manuellement sont documentées dans la méthode de collecte."]
    if current.get("funding"):
        funds = current["funding"]
        lines += ["", "## Premiers bénéficiaires par dispositif", "",
                  "Chaque montant cumule les lignes d’un même SIREN sur un exercice. Les trois périmètres se lisent séparément."]
        registers = [("Associations · montant recensé", funds["associations"]),
                     ("De minimis · montant octroyé (ESB)", funds["companies"][-1]),
                     ("Presse · versement hors aide à la distribution", funds["press"])]
        for label, register in registers:
            lines += ["", f"### {label} · {register['year']}", ""]
            for rank, row in enumerate(register["rows"][:3], 1):
                euros, remainder = divmod(abs(row["amount"]), 100)
                amount = ("−" if row["amount"] < 0 else "") + f"{euros:,}".replace(",", " ") + f",{remainder:02d} €"
                lines.append(f"{rank}. {row['name']} · {amount} · SIREN {row['siren']}. [Source]({row['source']})")
    return "\n".join(lines) + "\n"


class CultureLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.new = set()

    def handle_starttag(self, tag, attrs):
        if tag != "a":
            return
        target = urljoin("https://www.culture.gouv.fr", dict(attrs).get("href") or "")
        url = urlsplit(target)
        match = re.search(r"/tableaux-des-aides-a-la-presse-(20\d{2})/?$", url.path)
        if url.hostname == "www.culture.gouv.fr" and match and int(match[1]) > 2025:
            self.new.add(target)


def watch_annual_sources(read):
    lines = ["", "## Veille sur les nouveaux millésimes", ""]
    for query, label, reference in [
        ("effort financier en faveur des associations", "Annexe associations", 2025),
        ("opérateurs budgets initiaux compte résultat", "Opérateurs", 2027),
    ]:
        url = HOST + "/api/explore/v2.1/catalog/datasets?" + urlencode(dict(where=f'search("{query}")', limit=100))
        try:
            records = json.loads(read(url))
            newer = []
            for item in records["results"]:
                title = item["metas"]["default"]["title"]
                match = re.search(r"\bPLF\s*[- ]?\s*((?:20)?\d{2})\b", title, re.I)
                if match and 2000 + int(match[1]) % 100 > reference:
                    newer.append(dataset(item["dataset_id"]))
            lines.append(f"- {label} · " + (", ".join(sorted(set(newer))) if newer else "aucun millésime plus récent repéré dans le catalogue consulté."))
        except (URLError, TimeoutError, ValueError, KeyError) as error:
            lines.append(f"- {label} · vérification du catalogue indisponible ({type(error).__name__}).")
    try:
        index = CultureLinks()
        index.feed(read("https://www.culture.gouv.fr/thematiques/presse-ecrite/tableaux-des-titres-de-presse-aides").decode())
        lines.append("- Presse · " + (", ".join(sorted(index.new)) if index.new else "aucun nouveau tableau repéré sur la page du ministère."))
    except (URLError, TimeoutError, ValueError) as error:
        lines.append(f"- Presse · page du ministère indisponible ({type(error).__name__}).")
    return "\n".join(lines)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("previous", type=Path)
    parser.add_argument("current", type=Path)
    parser.add_argument("--veille", action="store_true", help="Interroger les catalogues officiels de publications annuelles")
    args = parser.parse_args()
    print(report(json.loads(args.previous.read_text()), json.loads(args.current.read_text()),
                 datetime.now(timezone.utc).date()), end="")
    if args.veille:
        from refresh import read
        print(watch_annual_sources(read))
