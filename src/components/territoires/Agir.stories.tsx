import type { Meta, StoryObj } from "@storybook/react";
import { Agir } from "./Agir";

const meta: Meta<typeof Agir> = {
  title: "Territoires/Agir",
  component: Agir,
  args: { departmentCode: "35" },
};

export default meta;
type Story = StoryObj<typeof Agir>;

export const Commune: Story = {};

/** With the sheet of the town hall, as the Annuaire de l'administration gives it. */
export const AvecCoordonnees: Story = {
  args: {
    coordonnees: {
      modifieLe: "2026-09-01",
      fiche: {
        nom: "Mairie - Rennes",
        adresse: { lignes: ["Place de la Mairie"], codePostal: "35000", commune: "Rennes" },
        adressePostale: { lignes: ["CS 63126"], codePostal: "35031", commune: "Rennes Cedex" },
        telephone: "02 23 62 10 10",
        courriel: "contact@mairie.example",
        siteWeb: "https://metropole.rennes.fr/",
        horaires: [
          { du: "Lundi", au: "Vendredi", heures: [["08:30", "17:00"]] },
          { du: "Samedi", au: "Samedi", heures: [["09:30", "12:00"]] },
        ],
        horairesNote: null,
        ficheUrl: "https://lannuaire.service-public.gouv.fr/bretagne/ille-et-vilaine/exemple",
      },
    },
  },
};
