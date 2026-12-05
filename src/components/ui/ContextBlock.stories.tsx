import type { Meta, StoryObj } from "@storybook/react";
import { BookMarked } from "lucide-react";
import { ContextBlock } from "./ContextBlock";

const meta: Meta<typeof ContextBlock> = {
  title: "UI/ContextBlock",
  component: ContextBlock,
  decorators: [
    (Story) => (
      <div className="max-w-md">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ContextBlock>;

export const Definition: Story = {
  args: {
    icon: BookMarked,
    title: "Impôts de production",
    titleId: "repere-exemple",
    children:
      "Impôts que les entreprises supportent du fait de leur activité, quels que soient la quantité ou la valeur des biens et services produits ou vendus.",
  },
};
