"""Rebuild the reviewable budget snapshot using only the Python standard library."""

import csv
import io
import json
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from tempfile import NamedTemporaryFile
from time import sleep
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import urlopen

OUT = Path(__file__).resolve().parents[2] / "src/data/budget"
NATIONAL = "https://data.economie.gouv.fr"
PLRG_25 = "projet-de-loi-relatif-aux-resultats-de-la-gestion-et-portant-approbation-des-comptes-de-lannee-plrg-2025"
YEARS = {
    2024: ("plrg-2024", "annexe1_etat_cp_2024_csv", "plf-2024-depenses-2024-selon-nomenclatures-destination-et-nature"),
    2025: (PLRG_25, "annexe1_etat_cp_2025csv", "plf25-depenses-2025-selon-destination"),
}
MARKETS = "decp-2022-marches-valides"
REGISTERS = [
    ("37261", "Frais de représentation et de mission du maire", "data.tours-metropole.fr", "frais-representation-maire-tours"),
    ("31555", "Frais de représentation du maire, 2023 et 2024", "data.toulouse-metropole.fr", "frais-de-representation-du-maire"),
    ("31555", "Frais de représentation du maire, 2025 et 2026", "data.toulouse-metropole.fr", "frais-de-representation-du-maire-2025-2026"),
    ("44109", "Déplacements des élus municipaux en 2024", "data.nantesmetropole.fr", "244400404_indemnites-deplacements-2024-elus-ville-de-nantes"),
    ("244400404", "Déplacements des élus métropolitains en 2024", "data.nantesmetropole.fr", "244400404_indemnites-deplacements-2024-elus-nantes-metropole"),
]


def read(url):
    with urlopen(url, timeout=60) as response:
        return response.read()


def api(host, dataset):
    return f"{host}/api/explore/v2.1/catalog/datasets/{dataset}"


def programmes(year, dataset, attachment, plf):
    url = f"{NATIONAL}/api/v2/catalog/datasets/{dataset}/attachments/{attachment}"
    ministries = defaultdict(set)
    for row in json.loads(read(api(NATIONAL, plf) + "/exports/json")):
        if (row.get("typebudget") or row.get("type_mission")) == "BG" and row.get("programme") is not None:
            ministry = row.get("libelle_ministere") or row.get("ministere")
            if ministry:
                ministries[str(int(row["programme"]))].add(ministry.strip())
    totals = {}
    seen = set()
    for row in csv.DictReader(io.StringIO(read(url).decode("utf-8-sig")), delimiter=";"):
        name, code = row["Programme"].strip().rsplit(" - ", 1)
        key = (code, row["Titre"])
        if key in seen:
            raise ValueError(f"Duplicate programme/title in {year}: {key}")
        seen.add(key)
        item = totals.setdefault(code, dict(code=code, name=name, mission=row["Mission"], ministries=sorted(ministries[code])))
        for field, column in [("initial", "LFI"), ("open", "Total_CP_Ouverts"), ("spent", "Depenses_constatees")]:
            cents = Decimal(row[column].replace(",", ".")) * 100
            if cents != cents.to_integral_value():
                raise ValueError(f"Unexpected precision in {column}")
            item[field] = item.get(field, 0) + int(cents)
    return dict(year=year, source=url, nomenclature=f"{NATIONAL}/explore/dataset/{plf}/", programmes=sorted(totals.values(), key=lambda p: p["code"]))


@lru_cache
def holder_name(siren):
    sleep(1.0)  # Respect the rate limit of the official business directory.
    url = "https://recherche-entreprises.api.gouv.fr/search?" + urlencode({"q": siren, "per_page": 1})
    try:
        companies = json.loads(read(url))["results"]
    except HTTPError as error:
        if error.code == 429:
            # The identifier and the directory link remain available in the source.
            return None
        raise
    for company in companies:
        if company["siren"] == siren and company.get("statut_diffusion") == "O":
            return company.get("nom_complet")
    return None


def contracts(city):
    buyer = city["siret"]
    query = dict(where=f'acheteur_id="{buyer}"', order_by="datenotification desc, id asc", limit=10)
    data = json.loads(read(api(NATIONAL, MARKETS) + "/records?" + urlencode(query)))
    rows = []
    for r in data["results"]:
        holders = []
        for i in range(1, 4):
            identifier = r.get(f"titulaire_id_{i}")
            # DECP marks empty conditional fields as CDL (including unused co-holders).
            if identifier and identifier not in {"CDL", "MQ", "INX"}:
                domestic = r.get(f"titulaire_typeidentifiant_{i}") == "SIRET" and identifier.isdigit() and len(identifier) == 14
                name = holder_name(identifier[:9]) if domestic else None
                holders.append(dict(id=identifier, name=name, directory=f"https://annuaire-entreprises.data.gouv.fr/etablissement/{identifier}" if domestic else None))
        reference = {"where": f'acheteur_id="{buyer}" and id={json.dumps(r["id"])}'}
        rows.append(dict(ref=r["id"], title=r["objet"], amount=r["montant"], date=r["datenotification"],
                         months=r["dureemois"], holders=holders, source=api(NATIONAL, MARKETS) + "/records?" + urlencode(reference)))
    return dict(code=city["code"], source=f"{NATIONAL}/explore/dataset/{MARKETS}/table/?" + urlencode({"refine.acheteur_id": buyer}), rows=rows)


def expenses(code, title, domain, dataset):
    host = "https://" + domain
    rows = []
    for r in json.loads(read(api(host, dataset) + "/exports/json")):
        if code == "37261":
            date, label, amount = r["date_de_la_commande"], r["libelle"], r["montant_ttc"]
            receipt = (r["recus"] or {}).get("url")
            if receipt and not receipt.startswith(api(host, dataset) + "/files/"):
                raise ValueError("Unexpected receipt host or dataset")
        elif code == "31555":
            date, label, amount = r["date_de_la_depense"][:10], r["description"], r["montant_en_euros"]
            receipt = None
        elif code in ("44109", "244400404"):
            date = f"{r['jours']} {r['mois']} 2024"
            label = f"{r['nom']} · {r['objet']} ({r['destination']})"
            amount, receipt = r["total"], None
        else:
            raise ValueError(f"No adapter for {dataset}")
        rows.append(dict(date=date, title=label, amount=round(amount, 2), receipt=receipt))
    if code in ("37261", "31555"):
        rows.sort(key=lambda r: r["date"], reverse=True)
    return dict(code=code, title=title, source=f"{host}/explore/dataset/{dataset}/", rows=rows)


if __name__ == "__main__":
    cities = json.loads((OUT / "territoires.json").read_text())
    snapshot = dict(asOf=datetime.now(timezone.utc).date().isoformat(),
                    years=[programmes(y, *sources) for y, sources in YEARS.items()],
                    contracts=[contracts(city) for city in cities],
                    expenses=[expenses(*register) for register in REGISTERS])
    if not all(y["programmes"] for y in snapshot["years"]):
        raise ValueError("Empty national accounts")
    # Replace only after every source has been fetched and parsed successfully.
    target = OUT / "snapshot.json"
    encoder = json.JSONEncoder(ensure_ascii=False, separators=(",", ":"))
    with NamedTemporaryFile("w", dir=OUT, encoding="utf-8", delete=False) as temp:
        for index, token in enumerate(encoder.iterencode(snapshot)):
            if index and token == "{":
                temp.write("\n")
            temp.write(token)
        temp.write("\n")
    Path(temp.name).replace(target)
