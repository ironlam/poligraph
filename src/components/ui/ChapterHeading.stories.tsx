import type { Meta, StoryObj } from "@storybook/react";
import { Folders } from "lucide-react";
import { ChapterHeading } from "./ChapterHeading";

const meta: Meta<typeof ChapterHeading> = {
  title: "UI/ChapterHeading",
  component: ChapterHeading,
};

export default meta;
type Story = StoryObj<typeof ChapterHeading>;

export const Numbered: Story = { args: { n: 1, title: "Qui parle, qui est cité" } };

export const WithIcon: Story = { args: { icon: Folders, title: "Dossiers communs" } };

export const InCard: Story = {
  args: { icon: Folders, title: "Dans le même dossier", size: "sm", as: "h3" },
};
