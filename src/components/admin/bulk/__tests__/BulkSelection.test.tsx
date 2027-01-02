import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ refresh: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: h.refresh }) }));
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));

import { BULK_MAX } from "@/lib/admin/bulk";
import {
  BULK_FAILURE_MESSAGE,
  BulkActionBar,
  BulkActionButton,
  BulkSelectionProvider,
  RowCheckbox,
  SelectAllCheckbox,
} from "../BulkSelection";

function List({
  ids,
  action,
  eligible,
}: {
  ids: string[];
  action: (ids: string[]) => Promise<{ ok: boolean; message: string }>;
  eligible?: (id: string) => boolean;
}) {
  return (
    <BulkSelectionProvider selectableIds={ids}>
      <SelectAllCheckbox label="Tout cocher" />
      {ids.map((id) => (
        <RowCheckbox key={id} id={id} label={`Cocher ${id}`} />
      ))}
      <BulkActionBar>
        <BulkActionButton
          label={(count) => `Publier ${count}`}
          confirmTitle={(count) => `Publier ces ${count} ?`}
          confirmDescription={() => "Confirmation"}
          action={action}
          eligible={eligible}
        />
      </BulkActionBar>
    </BulkSelectionProvider>
  );
}

describe("BulkSelection", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sends the ticked rows after confirmation, then clears and refreshes", async () => {
    const action = vi.fn(async () => ({ ok: true, message: "2 publiées" }));
    render(<List ids={["a", "b", "c"]} action={action} />);

    fireEvent.click(screen.getByLabelText("Cocher a"));
    fireEvent.click(screen.getByLabelText("Cocher c"));
    fireEvent.click(screen.getByRole("button", { name: "Publier 2" }));
    fireEvent.click(await screen.findByRole("button", { name: "Publier 2" }));

    await waitFor(() => expect(action).toHaveBeenCalledWith(["a", "c"]));
    await waitFor(() => expect(h.refresh).toHaveBeenCalled());
    expect(h.success).toHaveBeenCalledWith("2 publiées");
    expect(screen.getByLabelText("Cocher a")).not.toBeChecked();
  });

  it("acts only on the eligible rows of the selection", () => {
    render(<List ids={["a", "b"]} action={vi.fn()} eligible={(id) => id === "b"} />);
    fireEvent.click(screen.getByLabelText("Tout cocher"));
    expect(screen.getByRole("button", { name: "Publier 1" })).toBeInTheDocument();
  });

  it("keeps the selection and shows the refusal when the action refuses", async () => {
    const action = vi.fn(async () => ({ ok: false, message: "Sans source : b" }));
    render(<List ids={["a", "b"]} action={action} />);

    fireEvent.click(screen.getByLabelText("Tout cocher"));
    fireEvent.click(screen.getByRole("button", { name: "Publier 2" }));
    fireEvent.click(await screen.findByRole("button", { name: "Publier 2" }));

    await waitFor(() => expect(h.error).toHaveBeenCalledWith("Sans source : b"));
    expect(h.refresh).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Cocher a")).toBeChecked();
  });

  it("reports a thrown action instead of failing silently", async () => {
    const action = vi.fn(async () => {
      throw new Error("Non autorisé");
    });
    render(<List ids={["a"]} action={action} />);

    fireEvent.click(screen.getByLabelText("Cocher a"));
    fireEvent.click(screen.getByRole("button", { name: "Publier 1" }));
    fireEvent.click(await screen.findByRole("button", { name: "Publier 1" }));

    await waitFor(() => expect(h.error).toHaveBeenCalledWith(BULK_FAILURE_MESSAGE));
  });

  it("drops from the selection a row that left the view", () => {
    const { rerender } = render(<List ids={["a", "b"]} action={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Tout cocher"));
    rerender(<List ids={["a"]} action={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Publier 1" })).toBeInTheDocument();
  });

  it("enables the action at exactly BULK_MAX rows", () => {
    const ids = Array.from({ length: BULK_MAX + 1 }, (_, i) => `r${i}`);
    const action = vi.fn();
    render(<List ids={ids} action={action} eligible={(id) => id !== "r0"} />);
    fireEvent.click(screen.getByLabelText("Tout cocher"));
    expect(screen.getByRole("button", { name: `Publier ${BULK_MAX}` })).toBeEnabled();
  });

  it("disables the action past BULK_MAX", () => {
    const ids = Array.from({ length: BULK_MAX + 1 }, (_, i) => `r${i}`);
    const action = vi.fn();
    render(<List ids={ids} action={action} />);
    fireEvent.click(screen.getByLabelText("Tout cocher"));
    expect(screen.getByRole("button", { name: `Publier ${BULK_MAX + 1}` })).toBeDisabled();
    expect(action).not.toHaveBeenCalled();
  });
});
