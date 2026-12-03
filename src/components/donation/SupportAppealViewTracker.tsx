"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { SupportAppealPlacement } from "@/config/donation";
import { trackUmami } from "@/lib/umami";

/**
 * Sends `support_appeal_view` once, the first time half of the block is on screen.
 *
 * The children are rendered on the server and passed through: this wrapper only carries the
 * observer, so the block costs no layout shift and a few hundred bytes of script.
 */
export function SupportAppealViewTracker({
  placement,
  children,
}: {
  placement: SupportAppealPlacement;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        trackUmami("support_appeal_view", { placement });
        observer.disconnect();
      },
      { threshold: 0.5 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [placement]);

  return <div ref={ref}>{children}</div>;
}
