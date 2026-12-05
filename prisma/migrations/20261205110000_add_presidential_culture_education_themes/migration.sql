-- PostgreSQL must commit new enum values before a data migration can use them.
ALTER TYPE "ThemeCategory" ADD VALUE IF NOT EXISTS 'EDUCATION_RECHERCHE';
ALTER TYPE "ThemeCategory" ADD VALUE IF NOT EXISTS 'CULTURE';
ALTER TYPE "ThemeCategory" ADD VALUE IF NOT EXISTS 'SPORT_JEUNESSE';
