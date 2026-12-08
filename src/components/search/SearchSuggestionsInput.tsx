"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

export interface SearchSuggestionGroup {
  label: string;
  options: { href: string; label: string; detail: string }[];
}

/** Shared by the Parliament, affairs and territories forms; Enter without a choice stays a form submit. */
export function SearchSuggestionsInput<T>({
  id,
  name = "search",
  describedBy,
  endpoint,
  mapSuggestions,
  defaultValue = "",
  placeholder,
  inputClassName,
  required,
  notice,
}: {
  id: string;
  /** Query-string key of the free-text submit. */
  name?: string;
  describedBy?: string;
  endpoint: string;
  mapSuggestions: (response: T) => SearchSuggestionGroup[];
  defaultValue?: string;
  placeholder: string;
  inputClassName: string;
  required?: boolean;
  notice?: string;
}) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState(defaultValue);
  const [result, setResult] = useState<{ key: string; groups: SearchSuggestionGroup[] } | null>(
    null
  );
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [focused, setFocused] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dismissedRef = useRef(false);
  const key = `${endpoint}\n${query.trim()}`;
  const groups = result?.key === key ? result.groups : [];
  const options = groups.flatMap((g) => g.options);
  const expanded = focused && open && options.length > 0;

  useEffect(() => {
    const q = query.trim();
    if (!focused || q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const separator = endpoint.includes("?") ? "&" : "?";
        const response = await fetch(`${endpoint}${separator}q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!response.ok) return;
        const data = (await response.json()) as T;
        // Cancellation must also cover a response whose JSON is still being decoded.
        if (controller.signal.aborted) return;
        setResult({ key, groups: mapSuggestions(data) });
        setActive(-1);
        setOpen(!dismissedRef.current);
      } catch {
        // Offline, rate-limited or cancelled: free-text submit remains available.
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, focused, endpoint, key, mapSuggestions]);

  useEffect(() => {
    if (expanded && active >= 0) {
      document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: "nearest" });
    }
  }, [active, expanded, listId]);

  // Next's Form may navigate without unmounting the field. Closing at submit also prevents a
  // delayed response from reopening the list over the next page.
  useEffect(() => {
    const form = inputRef.current?.form;
    const close = () => {
      setOpen(false);
      setFocused(false);
    };
    form?.addEventListener("submit", close);
    return () => form?.removeEventListener("submit", close);
  }, []);

  return (
    <div
      ref={boxRef}
      className="relative min-w-0 flex-1"
      onBlur={(e) => {
        if (!boxRef.current?.contains(e.relatedTarget as Node)) {
          setOpen(false);
          setFocused(false);
          setActive(-1);
        }
      }}
    >
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="search"
        required={required}
        minLength={required ? 2 : undefined}
        maxLength={100}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-describedby={describedBy}
        aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
        value={query}
        onChange={(e) => {
          dismissedRef.current = false;
          setQuery(e.target.value);
          setOpen(false);
          setActive(-1);
        }}
        onFocus={() => {
          dismissedRef.current = false;
          setFocused(true);
          setOpen(options.length > 0);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") {
            dismissedRef.current = true;
            // Chrome empties a search field on Escape: closing the list must keep the query.
            if (expanded) {
              e.preventDefault();
              e.stopPropagation();
            }
            setOpen(false);
            setActive(-1);
          } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && options.length > 0) {
            e.preventDefault();
            dismissedRef.current = false;
            setOpen(true);
            setActive((i) =>
              e.key === "ArrowDown" ? (i + 1) % options.length : i <= 0 ? options.length - 1 : i - 1
            );
          } else if (e.key === "Enter" && expanded && active >= 0 && options[active]) {
            e.preventDefault();
            setOpen(false);
            setFocused(false);
            router.push(options[active].href);
          }
        }}
        placeholder={placeholder}
        className={inputClassName}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label="Suggestions"
        hidden={!expanded}
        className="absolute inset-x-0 top-full z-50 mt-2 max-h-[45vh] overflow-y-auto rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-lg"
      >
        {groups.map((group, gi) => {
          const start = groups.slice(0, gi).reduce((n, g) => n + g.options.length, 0);
          return (
            <li key={group.label} role="presentation">
              <p className="px-3 pt-2 pb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </p>
              <ul role="group" aria-label={group.label}>
                {group.options.map((option, oi) => (
                  <li
                    key={option.href}
                    id={`${listId}-${start + oi}`}
                    role="option"
                    aria-selected={start + oi === active}
                    onMouseEnter={() => setActive(start + oi)}
                  >
                    <Link
                      href={option.href}
                      prefetch={false}
                      tabIndex={-1}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setOpen(false);
                        setFocused(false);
                      }}
                      className={cn(
                        "flex min-h-11 flex-col justify-center rounded-lg px-3 py-2",
                        start + oi === active && "bg-muted"
                      )}
                    >
                      <span className="line-clamp-2 text-sm font-medium">{option.label}</span>
                      <span className="text-xs text-muted-foreground">{option.detail}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
        {notice && (
          <li role="presentation" className="border-t px-3 pt-2 text-xs text-muted-foreground">
            {notice}
          </li>
        )}
      </ul>
      <p className="sr-only" aria-live="polite">
        {expanded
          ? `${options.length} suggestions`
          : focused && open
            ? "Aucune suggestion. Validez pour rechercher dans les résultats."
            : ""}
      </p>
    </div>
  );
}
