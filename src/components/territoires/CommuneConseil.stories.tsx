import type { Meta, StoryObj } from "@storybook/react";
import { CommuneConseilSections } from "./CommuneConseil";

// Fictitious people and addresses.
const NOMS = [
  ["Bernard", "Sophie", "Maire"],
  ["Benali", "Karim", "1er adjoint"],
  ["Petit", "Jeanne", "2e adjointe"],
  ["Leroy", "Marc", null],
  ["Faure", "Inès", null],
  ["Durand", "Paul", null],
] as const;

const meta: Meta<typeof CommuneConseilSections> = {
  title: "Territoires/CommuneConseil",
  component: CommuneConseilSections,
  args: {
    commune: { inseeCode: "78498", name: "Poissy", departmentCode: "78" },
    aujourdhui: "2027-01-02",
    regimeCommun: true,
    decisionsPubliees: 0,
    coordonnees: null,
    seances: { seances: [], total: 0, tronque: false },
    conseil: {
      state: "DISPONIBLE",
      recordedCount: NOMS.length,
      membres: NOMS.map(([lastName, firstName, functionLabel]) => ({
        lastName,
        firstName,
        functionLabel,
        subdivisionLabel: null,
      })),
      registerDate: "2026-11-20",
      source: {
        label: "Répertoire national des élus, ministère de l'Intérieur",
        url: "https://www.data.gouv.fr/datasets/repertoire-national-des-elus-1",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof CommuneConseilSections>;

/** Before any reviewed report: the page stays out of the index. */
export const SansSeance: Story = {};

export const AvecSeances: Story = {
  args: {
    decisionsPubliees: 3,
    seances: {
      total: 5,
      tronque: false,
      seances: [
        {
          date: "2027-01-20",
          documents: [
            {
              id: "a",
              date: "2027-01-20",
              document: "ORDRE_DU_JOUR",
              url: "https://www.ville.example/odj.pdf",
              hote: "ville.example",
            },
          ],
        },
        {
          date: "2026-12-15",
          documents: (["LISTE_DELIBERATIONS", "PROCES_VERBAL", "VIDEO"] as const).map((d, i) => ({
            id: `b${i}`,
            date: "2026-12-15",
            document: d,
            url: `https://www.ville.example/${d.toLowerCase()}`,
            hote: "ville.example",
          })),
        },
      ],
    },
  },
};
