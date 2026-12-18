"""Comparable public accounts and grants. Money is stored in integer euro cents."""
import csv
import io
import json
import re
import time
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP
from functools import lru_cache
from urllib.error import HTTPError
from urllib.parse import urlencode

HOST = "https://data.economie.gouv.fr"
ASSOCIATIONS = "plf25-donnees-de-l-annexe-jaune-effort-financier-de-l-etat-en-faveur-des-associations"
MINIMIS = "aides_minimis"
OPERATORS = "plf-2027-operateurs-budgets-initiaux-compte-resultat"
PRESS_PAGE = "https://www.culture.gouv.fr/thematiques/presse-ecrite/soutien-public-a-la-presse/tableaux-des-aides-a-la-presse-2025"
PRESS_BOOK = "https://www.culture.gouv.fr/mc/content/download/397591/file/Tableau%20des%20aides%20%C3%A0%20la%20presse%202025.xlsx?inLanguage=fre-FR&version=1"
STATE = {
    "DGDDI - Economie Finances", "DGE - Economie Finances", "DGEFP - Ministère Travail",
    "DGFIP - Economie Finances", "DGOM - Ministère des Outre-mer", "Ministère Agriculture",
    "Ministère de la Culture", "Ministère de la Transition écologique", "SGAE - Premier Ministre",
    "SGPI - Premier Ministre", "DDPP du Loiret", "DDT des Vosges",
}
LIMIT = 25


def dataset(slug):
    return f"{HOST}/explore/dataset/{slug}/"


def api(slug, path, **params):
    url = f"{HOST}/api/explore/v2.1/catalog/datasets/{slug}/{path}"
    return url + "?" + urlencode(params) if params else url


def export(read, slug, **params):
    data = read(api(slug, "exports/csv", **params)).decode("utf-8-sig")
    return csv.DictReader(io.StringIO(data), delimiter=";")


def cents(value):
    return int((Decimal(value) * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def siren(value):
    if not re.fullmatch(r"[0-9]{9}(?:[0-9]{5})?", value):
        return None
    digits = value[:9]
    checksum = sum(sum(divmod(int(d) * (1 + i % 2), 10)) for i, d in enumerate(digits))
    return digits if checksum % 10 == 0 and digits != "000000000" else None


def ranked(records, year, source, citation, eligible=lambda _: True):
    totals = defaultdict(Decimal)
    labels = defaultdict(set)
    counts = defaultdict(int)
    excluded = 0
    for identifier, name, amount in records:
        key = siren(identifier)
        if not key:
            excluded += 1
            continue
        totals[key] += Decimal(amount)
        labels[key].add(" ".join(name.split()))
        counts[key] += 1
    rows = []
    for key in sorted(totals, key=lambda k: (-cents(totals[k]), k)):
        if eligible(key):
            rows.append(dict(siren=key, name=min(labels[key]), amount=cents(totals[key]),
                             entries=counts[key], source=citation(key)))
            if len(rows) == LIMIT:
                break
    if not rows:
        raise ValueError(f"No eligible beneficiary in {source}")
    return dict(year=year, source=source, records=sum(counts.values()), unlinked=excluded, rows=rows)


def commercial_form(read):
    @lru_cache(maxsize=None)
    def eligible(key):
        url = "https://recherche-entreprises.api.gouv.fr/search?" + urlencode(dict(q=key, per_page=1))
        for attempt in range(4):
            time.sleep(0.18)
            try:
                results = json.loads(read(url))["results"]
                break
            except HTTPError as error:
                if attempt == 3 or error.code not in (429, 502, 503, 504):
                    raise
                time.sleep(2 ** attempt)
        for record in results:
            if record["siren"] == key:
                form = record["nature_juridique"] or ""
                # Commercial companies, excluding national and mixed-economy company forms.
                return form.startswith("5") and form not in {"5410", "5415", "5510", "5515", "5610", "5615"}
        return False
    return eligible


def associations(read):
    data = export(read, ASSOCIATIONS)
    rows = ((r["siren"], r["denomination"], r["montant"]) for r in data
            if re.fullmatch(r"92[0-9]{2}", r["categorie_juridique"]))
    return ranked(rows, 2023, dataset(ASSOCIATIONS), lambda k: api(ASSOCIATIONS, "exports/csv", where=f'siren="{k}" and categorie_juridique like "92*"'))


def small_grants(read, eligible):
    periods = defaultdict(list)
    for r in export(read, MINIMIS):
        if (r["instrument_aide"] == "Subvention directe" and r["pays_beneficiaire"] == "France"
                and (r["autorite"] in STATE or r["autorite"].startswith("Préfecture "))):
            y = int(r["date_octroi"][:4])
            periods[y].append((r["identifiant_beneficiaire"], r["nom_beneficiaire"], r["montant_esb"]))
    if not periods:
        raise ValueError("Empty de minimis register")
    authorities = ",".join(json.dumps(a, ensure_ascii=False) for a in sorted(STATE))
    def citation(key, year):
        condition = (f'identifiant_beneficiaire like "{key}*" and instrument_aide="Subvention directe" '
                     f'and pays_beneficiaire="France" and (autorite in ({authorities}) or autorite like "Préfecture *") '
                     f"and date_octroi >= date'{year}-01-01' and date_octroi < date'{year + 1}-01-01'")
        return api(MINIMIS, "exports/csv", where=condition)
    return [ranked(rows, y, dataset(MINIMIS), lambda k: citation(k, y), eligible)
            for y, rows in sorted(periods.items())]


def press(read, eligible):
    with zipfile.ZipFile(io.BytesIO(read(PRESS_BOOK))) as book:
        sheets = ET.fromstring(book.read("xl/workbook.xml")).findall(".//{*}sheet")
        sheet = next(s for s in sheets if s.get("name") == "Versement 2025")
        rel = sheet.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")
        refs = ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))
        path = next(r.get("Target") for r in refs if r.get("Id") == rel)
        sheet_rows = ET.fromstring(book.read("xl/" + path)).findall(".//{*}row")
        strings = ["".join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        records = []
        references = defaultdict(list)
        for row in sheet_rows:
            cells = {}
            for cell in row.findall("{*}c"):
                value = cell.findtext("{*}v")
                if value is not None:
                    cells[re.sub(r"\d+", "", cell.get("r"))] = strings[int(value)] if cell.get("t") == "s" else value
            if row.get("r") == "2":
                expected = {"B": "SIREN", "D": "Dénomination", "N": "Aide à la distribution", "S": "Total des aides versées"}
                if any(cells.get(k) != v for k, v in expected.items()):
                    raise ValueError("Review the Culture workbook headers")
            elif "S" in cells and cells.get("A"):
                # The distribution subsidy is passed through to the distributor.
                retained = Decimal(cells["S"]) - Decimal(cells.get("N", "0"))
                identifier = cells.get("B", "").strip()
                records.append((identifier, cells.get("D", ""), retained))
                references[identifier].append(int(row.get("r")))
    result = ranked(records, 2025, PRESS_PAGE, lambda _: PRESS_BOOK, eligible)
    for beneficiary in result["rows"]:
        beneficiary["lines"] = references[beneficiary["siren"]]
    return result


def council_accounts(read, slug, text_year=False):
    where = 'cbudg="1" and bal="DEF" and nomen="M57" and compte="65312"'
    latest = json.loads(read(api(slug, "records", select="exer", where=where, order_by="exer desc", limit=1)))
    year = int(latest["results"][0]["exer"])
    # The source exposes exer as a year-precision date.
    year_field = "exer" if text_year else 'date_format(exer, "YYYY")'
    where += f' and {year_field}="{year}"'
    rows = []
    for r in export(read, slug, select="lbudg,siren,obnetdeb", where=where):
        rows.append(dict(name=r["lbudg"], siren=r["siren"], amount=cents(r["obnetdeb"]),
                         source=api(slug, "records", where=where + f' and siren="{r["siren"]}"')))
    if not rows or len({r["siren"] for r in rows}) != len(rows):
        raise ValueError(f"Unexpected set of councils in {slug}")
    return dict(year=year, source=dataset(slug), rows=sorted(rows, key=lambda r: (-r["amount"], r["siren"])))


def operators(read):
    rows = []
    name = "operateur_ou_categorie_d_operateurs_en_nomenclature_2027"
    for r in export(read, OPERATORS):
        rows.append(dict(name=r[name], count=int(r["nombre_d_operateurs"]),
                         charges=cents(r["cr_total_des_charges_bi_2026"]),
                         state=cents(r["cr_subvention_de_l_etat_bi_2026"]),
                         source=api(OPERATORS, "records", where=f'{name}={json.dumps(r[name], ensure_ascii=False)}')))
    if not rows or len({r["name"] for r in rows}) != len(rows):
        raise ValueError("Unexpected operator nomenclature")
    return dict(year=2026, source=dataset(OPERATORS), rows=sorted(rows, key=lambda r: (-r["charges"], r["name"])))


def collect(read):
    eligible = commercial_form(read)
    return dict(associations=associations(read), companies=small_grants(read, eligible), press=press(read, eligible),
                intermunicipal=council_accounts(read, "balances-comptables-des-groupements-a-fiscalite-propre-depuis-2010", text_year=True),
                departments=council_accounts(read, "balances-comptables-des-departements"),
                regions=council_accounts(read, "balances-comptables-des-regions-"), operators=operators(read))
