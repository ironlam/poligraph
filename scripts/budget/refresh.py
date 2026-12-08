"""Rebuild the reviewable budget snapshot using only the Python standard library."""

import csv
import payment_delays
import public_funding
import io
import json
import re
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from tempfile import NamedTemporaryFile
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


def ministry_catalogue(query):
    params = urlencode({"q": query, "organization": "534fff8ea3a7292c64a77f02", "page_size": 100})
    return json.loads(read("https://www.data.gouv.fr/api/1/datasets/?" + params))["data"]


def discover_exercise(year):
    reports = [d for d in ministry_catalogue(f"PLRG {year}")
               if d["title"].strip().endswith(f"(PLRG) {year}")]
    if not reports:
        return None  # The accounts have not yet been published.
    links = [r["url"] for d in reports for r in d["resources"]
             if r["title"].casefold() == f"annexe1-etat_cp-{year}.csv"]
    if len(links) != 1:
        raise ValueError(f"Ambiguous or missing CP annex for {year}")
    annex = re.fullmatch(re.escape(NATIONAL) + r"/api/v2/catalog/datasets/([\w-]+)/attachments/([\w-]+)", links[0])
    candidates = ministry_catalogue(f"PLF {year} destination")
    for title in [f"PLF {year} - Dépenses {year} selon destination",
                  f"PLF {year} - Dépenses {year} selon nomenclatures destination et nature"]:
        sources = [r["url"] for d in candidates if d["title"].strip() == title
                   for r in d["resources"] if r["format"] == "json"]
        if annex and len(sources) == 1:
            plf = re.fullmatch(re.escape(NATIONAL) + r"/api/explore/v2.1/catalog/datasets/([\w-]+)/exports/json(?:\?.*)?", sources[0])
            if plf:
                return (*annex.groups(), plf.group(1))
    raise ValueError(f"Review the official programme nomenclature for {year}")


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


def debt():
    source = "https://bdm.insee.fr/series/sdmx/data/DETTE-TRIM-APU-2020?lastNObservations=5"
    by_id = {s.attrib["IDBANK"]: s for s in ET.fromstring(read(source)).findall(".//{*}Series")}
    ids = {"amount": "010777616", "share": "010777608", "state": "010777610",
           "agencies": "010777613", "local": "010777626", "social": "010777625"}
    observations = {}
    for key, identifier in ids.items():
        series = by_id[identifier]
        observations[key] = {obs.attrib["TIME_PERIOD"]: float(obs.attrib["OBS_VALUE"])
                             for obs in series.findall("{*}Obs")}
    # Use one complete vintage. Missing observations must fail the refresh.
    periods = sorted(observations["amount"])
    if len(periods) != 5 or any(set(values) != set(periods) for values in observations.values()):
        raise ValueError("Incomplete Insee quarter")
    return dict(source=source, quarters=[dict(period=p, **{k: v[p] for k, v in observations.items()}) for p in periods])


def municipal_fees(current_year, previous_year=2025):
    year = max(2025, previous_year)
    def dataset(y):
        return api(NATIONAL, f"balances-comptables-des-communes-en-{y}")
    for candidate in range(year + 1, current_year):
        try:
            read(dataset(candidate))
        except HTTPError as err:
            if err.code == 404:
                continue
            raise
        year = candidate

    cities = [c for c in json.loads((OUT / "territoires.json").read_text()) if c.get("largeCity")]
    by_siren = {c["siret"][:9]: c["code"] for c in cities}
    fields = {"65312": "mission", "65316": "representation"}
    restriction = 'cbudg="1" and bal="DEF" and nomen="M57" and compte in ("65312","65316")'
    records = dataset(year) + "/records?"
    def query(where):
        return records + urlencode(dict(select="exer,lbudg,siren,compte,obnetdeb", where=restriction + " and " + where, limit=100))
    rows = {}
    for siren, code in by_siren.items():
        rows[code] = dict(code=code, mission=None, representation=None, source=query(f'siren="{siren}"'))
    # Two accounts per buyer. Batch below the public API limit of 100 rows.
    identifiers = sorted(by_siren)
    for start in range(0, len(identifiers), 40):
        ids = ",".join(f'"{s}"' for s in identifiers[start:start + 40])
        response = json.loads(read(query(f"siren in ({ids})")), parse_float=Decimal)
        if response["total_count"] != len(response["results"]) or not response["results"]:
            raise ValueError(f"Incomplete municipal balances for {year}")
        for record in response["results"]:
            row = rows[by_siren[record["siren"]]]
            field = fields[record["compte"]]
            cents = Decimal(record["obnetdeb"]) * 100
            if row[field] is not None or cents != cents.to_integral_value() or str(year) != record["exer"]:
                raise ValueError(f"Unexpected municipal balance for {row['code']}, {field}")
            row[field] = int(cents)
    return dict(year=year, rows=sorted(rows.values(), key=lambda r: r["code"]))


def expenses(code, title, domain, dataset):
    host = "https://" + domain
    rows = []
    for r in json.loads(read(api(host, dataset) + "/exports/json")):
        official = None
        if code == "37261":
            date, label, amount = r["date_de_la_commande"], r["libelle"], r["montant_ttc"]
            receipt = (r["recus"] or {}).get("url")
            if receipt and not receipt.startswith(api(host, dataset) + "/files/"):
                raise ValueError("Unexpected receipt host or dataset")
        elif code == "31555":
            date, label, amount = r["date_de_la_depense"][:10], r["description"], r["montant_en_euros"]
            receipt = None
        elif code in ("44109", "244400404"):
            parts = [re.sub(r"\b2024\b", "", str(r[k])).strip() for k in ("jours", "mois") if r.get(k)]
            date = " ".join(dict.fromkeys(part for part in [*parts, "2024"] if part))
            official = (r["nom"] or "").strip() or None
            label = " · ".join(filter(None, [official, r["objet"], r["destination"]]))
            amount, receipt = r["total"], None
        else:
            raise ValueError(f"No adapter for {dataset}")
        rows.append(dict(date=date, title=label, amount=round(amount, 2), receipt=receipt, official=official, noteAmount=r.get("etat_de_frais")))
    # Exports have no guaranteed order. Keep identical inputs byte-stable.
    rows.sort(key=lambda row: json.dumps(row, ensure_ascii=False, sort_keys=True))
    if code in ("37261", "31555"):
        rows.sort(key=lambda r: r["date"], reverse=True)
    return dict(code=code, title=title, source=f"{host}/explore/dataset/{dataset}/", rows=rows)


if __name__ == "__main__":
    today = datetime.now(timezone.utc).date()
    exercises = dict(YEARS)
    for year in range(max(YEARS) + 1, today.year):
        source = discover_exercise(year)
        if source:
            exercises[year] = source
    target = OUT / "snapshot.json"
    previous = json.loads(target.read_text()) if target.exists() else {}
    snapshot = dict(paymentDelays=payment_delays.collect(read, today.year, previous.get("paymentDelays", {}).get("year", 2025)),
                    funding=public_funding.collect(read),
                    municipalFees=municipal_fees(today.year, previous.get("municipalFees", {}).get("year", 2025)),
                    asOf=today.isoformat(),
                    years=[programmes(y, *sources) for y, sources in exercises.items()],
                    debt=debt(),
                    expenses=[expenses(*register) for register in REGISTERS])
    if not all(y["programmes"] for y in snapshot["years"]) or not all(r["rows"] for r in snapshot["expenses"]):
        raise ValueError("Empty source; retaining previous edition")
    # Replace only after every source has been fetched and parsed successfully.
    if any(y["year"] not in exercises for y in previous.get("years", [])):
        raise ValueError("A previously published exercise disappeared")
    if all(previous.get(k) == v for k, v in snapshot.items() if k != "asOf") and previous.keys() == snapshot.keys():
        raise SystemExit(0)
    encoder = json.JSONEncoder(ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    with NamedTemporaryFile("w", dir=OUT, encoding="utf-8", delete=False) as temp:
        for index, token in enumerate(encoder.iterencode(snapshot)):
            if index and token == "{":
                temp.write("\n")
            temp.write(token)
        temp.write("\n")
    Path(temp.name).replace(target)
