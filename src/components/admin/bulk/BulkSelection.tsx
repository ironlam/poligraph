"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { BULK_MAX, type BulkActionResult } from "@/lib/admin/bulk";

/**
 * Grouped moderation on an admin list: a checkbox per row, one to tick the whole page, and a bar
 * pinned to the bottom of the screen that carries the batch actions.
 *
 * The module owns the mechanism (selection, confirmation, pending state, feedback, refresh). The
 * screen owns the policy: which rows can be ticked, which actions the bar offers, and what each
 * confirmation says.
 */

interface SelectionState {
  /** Ticked ids, in the order of the list, restricted to the rows currently shown. */
  selectedIds: string[];
  selectableIds: string[];
  isSelected: (id: string) => boolean;
  toggle: (id: string, checked: boolean) => void;
  setAll: (checked: boolean) => void;
  clear: () => void;
  /** True while one batch of the bar runs: the other actions wait for it. */
  running: boolean;
  setRunning: (running: boolean) => void;
}

const SelectionContext = createContext<SelectionState | null>(null);

export function BulkSelectionProvider({
  selectableIds,
  children,
}: {
  /** The rows of the current view that may join a batch. */
  selectableIds: string[];
  children: ReactNode;
}) {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set());
  const [running, setRunning] = useState(false);

  // A batch only ever acts on ticked rows that are still in the view (filter, page, reload after
  // a batch). A tick on a row that left the view is dropped at the next change of the selection.
  const selectedIds = useMemo(
    () => selectableIds.filter((id) => ticked.has(id)),
    [selectableIds, ticked]
  );

  const toggle = useCallback(
    (id: string, checked: boolean) => {
      setTicked((current) => {
        const visible = new Set(selectableIds);
        const next = new Set([...current].filter((tickedId) => visible.has(tickedId)));
        if (checked) next.add(id);
        else next.delete(id);
        return next;
      });
    },
    [selectableIds]
  );

  const setAll = useCallback(
    (checked: boolean) => setTicked(checked ? new Set(selectableIds) : new Set()),
    [selectableIds]
  );
  const clear = useCallback(() => setTicked(new Set()), []);

  const value = useMemo<SelectionState>(
    () => ({
      selectedIds,
      selectableIds,
      isSelected: (id) => ticked.has(id),
      toggle,
      setAll,
      clear,
      running,
      setRunning,
    }),
    [selectedIds, selectableIds, ticked, toggle, setAll, clear, running]
  );

  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export function useBulkSelection(): SelectionState {
  const state = useContext(SelectionContext);
  if (!state) throw new Error("useBulkSelection must be used inside BulkSelectionProvider");
  return state;
}

const CHECKBOX_CLASS = "h-5 w-5 cursor-pointer accent-primary";
// 44 px touch target around a 20 px box.
const TARGET_CLASS = "inline-flex h-11 w-11 shrink-0 items-center justify-center";

export function RowCheckbox({ id, label }: { id: string; label: string }) {
  const { isSelected, toggle } = useBulkSelection();
  return (
    <label className={TARGET_CLASS} title={label}>
      <input
        type="checkbox"
        className={CHECKBOX_CLASS}
        checked={isSelected(id)}
        onChange={(event) => toggle(id, event.target.checked)}
        aria-label={label}
      />
    </label>
  );
}

export function SelectAllCheckbox({ label }: { label: string }) {
  const { selectedIds, selectableIds, setAll } = useBulkSelection();
  const ref = useRef<HTMLInputElement>(null);
  const all = selectableIds.length > 0 && selectedIds.length === selectableIds.length;
  const some = selectedIds.length > 0 && !all;

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = some;
  }, [some]);

  if (selectableIds.length === 0) return null;
  return (
    <label className={`${TARGET_CLASS} w-auto gap-2 pr-2 text-sm font-medium`}>
      <input
        ref={ref}
        type="checkbox"
        className={CHECKBOX_CLASS}
        checked={all}
        onChange={(event) => setAll(event.target.checked)}
      />
      {label}
    </label>
  );
}

/** Pinned to the bottom of the viewport, shown only while something is ticked. */
export function BulkActionBar({ children }: { children: ReactNode }) {
  const { selectedIds, clear } = useBulkSelection();
  const count = selectedIds.length;

  return (
    <div
      role="region"
      aria-label="Actions groupées"
      className={`sticky bottom-0 z-20 border-t border-border bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-2px_8px_rgba(0,0,0,0.08)] backdrop-blur sm:rounded-t-xl ${
        count === 0 ? "hidden" : ""
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <p aria-live="polite" className="mr-auto text-sm font-medium">
          {count} sélectionné{count > 1 ? "s" : ""}
        </p>
        {children}
        <Button type="button" variant="ghost" className="min-h-11" onClick={clear}>
          Tout désélectionner
        </Button>
      </div>
    </div>
  );
}

interface BulkActionButtonProps {
  label: (count: number) => string;
  confirmTitle: (count: number) => string;
  confirmDescription: (count: number) => string;
  action: (ids: string[]) => Promise<BulkActionResult>;
  variant?: "default" | "destructive" | "outline";
  /** Called after a batch that succeeded, in addition to the server refresh. */
  onDone?: () => void | Promise<void>;
  /** Restricts the batch to the ticked rows this action applies to. Defaults to all of them. */
  eligible?: (id: string) => boolean;
}

export const BULK_FAILURE_MESSAGE =
  "L'action groupée n'a pas abouti (session expirée ou réseau). Rechargez la page et réessayez.";

/**
 * One batch action of the bar: asks for confirmation, runs the server action, reports its answer,
 * clears the selection and refreshes the server data. A thrown action (session lost, network) is
 * reported like a refusal.
 */
export function BulkActionButton({
  label,
  confirmTitle,
  confirmDescription,
  action,
  variant = "default",
  onDone,
  eligible,
}: BulkActionButtonProps) {
  const { selectedIds, clear, running, setRunning } = useBulkSelection();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const ids = eligible ? selectedIds.filter(eligible) : selectedIds;
  const count = ids.length;

  function run() {
    setOpen(false);
    setRunning(true);
    startTransition(async () => {
      try {
        const result = await action(ids);
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        toast.success(result.message);
        clear();
        await onDone?.();
        router.refresh();
      } catch {
        // In production the message of an error thrown by a server action does not reach the
        // client: say what to do instead of showing a generic English text.
        toast.error(BULK_FAILURE_MESSAGE);
      } finally {
        setRunning(false);
      }
    });
  }

  if (count === 0) return null;
  const overLimit = count > BULK_MAX;
  return (
    <>
      {overLimit && (
        <span className="w-full text-xs text-destructive">
          {label(count)} : au plus {BULK_MAX} par lot, décochez-en {count - BULK_MAX}.
        </span>
      )}
      <Button
        type="button"
        variant={variant}
        className="min-h-11"
        disabled={pending || running || overLimit}
        aria-busy={pending}
        onClick={() => setOpen(true)}
      >
        {label(count)}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        onConfirm={run}
        title={confirmTitle(count)}
        description={confirmDescription(count)}
        confirmLabel={label(count)}
        variant={variant === "destructive" ? "destructive" : "default"}
      />
    </>
  );
}
