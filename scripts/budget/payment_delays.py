"""Compare consecutive annual DGFiP means, joining municipal principal budgets by SIRET."""
import re
from decimal import Decimal
from urllib.error import HTTPError

from public_funding import api, dataset, export


def slug(year):
    return f"delai-paiement-moyen-collectivites-{year}"


def budgets(read, year):
    records = export(read, slug(year), where='type_bc="BP" and type_budget_collectivite="Commune"')
    result = {}
    for row in records:
        identifier = row["code_insee"]  # DGFiP's data dictionary defines this field as the budget SIRET.
        if not re.fullmatch(r"[0-9]{14}", identifier) or identifier in result:
            raise ValueError(f"Ambiguous municipal budget in {year}: {identifier}")
        days = Decimal(row["dgp_annuel_moyen"])
        if not days.is_finite() or days < 0:
            raise ValueError(f"Invalid annual payment delay for {identifier}")
        result[identifier] = (days, row["libelle_budget_collectivite"], row["libelle_departement_bc"])
    if not result:
        raise ValueError(f"Empty DGFiP payment register for {year}")
    return result


def compare(before, after, year):
    common = before.keys() & after.keys()
    if not common:
        raise ValueError("No matching municipal budgets")
    rows = []
    for identifier in common:
        first = before[identifier][0]
        last, name, department = after[identifier]
        if first > 60 and last > 60:
            rows.append(dict(siret=identifier, name=name.strip().removesuffix(" -"), department=department,
                             before=float(first), after=float(last)))
    return dict(year=year, source=dataset(slug(year)), previousSource=dataset(slug(year - 1)),
                beforeCount=len(before), afterCount=len(after), matched=len(common),
                rows=sorted(rows, key=lambda r: (-r["after"], r["siret"])))


def collect(read, current_year, last_year=2025):
    year = max(2025, last_year)
    for candidate in range(year + 1, current_year):
        try:
            read(api(slug(candidate), "records", limit=1))
        except HTTPError as error:
            if error.code == 404:
                continue
            raise
        year = candidate
    return compare(budgets(read, year - 1), budgets(read, year), year)
