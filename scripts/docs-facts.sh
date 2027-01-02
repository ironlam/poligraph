#!/usr/bin/env bash
# Chiffres de structure cités par la documentation (README, docs/ARCHITECTURE.md).
# Lecture seule : ne touche ni la base ni le réseau, et ne modifie aucun fichier.
#
# Usage : bash scripts/docs-facts.sh
#
# Chaque ligne donne le chiffre et sa règle de comptage. Recopier le chiffre dans la doc avec la
# date de mesure, jamais de mémoire.

set -euo pipefail
cd "$(dirname "$0")/.."

count() { wc -l | tr -d ' '; }

echo "Mesure du $(date +%d/%m/%Y) sur $(git rev-parse --short HEAD)"
echo

pages=$(find src/app -name page.tsx | count)
admin=$(find src/app/admin -name page.tsx | count)
echo "pages                 $pages   fichiers page.tsx sous src/app"
echo "pages admin           $admin   fichiers page.tsx sous src/app/admin"
echo "route handlers        $(find src/app -name route.ts | count)   fichiers route.ts sous src/app"
echo "modèles Prisma        $(grep -c '^model ' prisma/schema.prisma)   lignes 'model' de prisma/schema.prisma"
echo "enums Prisma          $(grep -c '^enum ' prisma/schema.prisma)   lignes 'enum' de prisma/schema.prisma"
echo "composants            $(find src/components -mindepth 1 -maxdepth 1 -type d | count)   répertoires de premier niveau sous src/components"
echo "synchronisation       $(find src/services/sync -maxdepth 1 -name '*.ts' ! -name '*.test.ts' | count)   fichiers .ts de src/services/sync (niveau 1, hors tests)"
echo "modules de données    $(find src/lib/data -maxdepth 1 -name '*.ts' ! -name '*.test.ts' | count)   fichiers .ts de src/lib/data (niveau 1, hors tests)"
echo "scripts               $(find scripts -type f | count)   fichiers sous scripts/"
echo "fichiers de tests     $(git ls-files | grep -cE '\.test\.tsx?$')   fichiers *.test.ts(x) suivis par Git"

# Les fonctions Inngest sont comptées dans le tableau servi par /api/inngest. L'import exige une
# DATABASE_URL syntaxiquement valide : une adresse factice suffit, aucune connexion n'est ouverte.
inngest=$(DATABASE_URL="postgresql://docs:docs@127.0.0.1:1/docs" npx --no-install tsx -e \
  'import("./src/inngest/index.ts").then((m) => console.log(m.functions.length))' 2>/dev/null |
  tail -1 || true)
echo "fonctions Inngest     ${inngest:-?}   longueur du tableau 'functions' de src/inngest/index.ts"
