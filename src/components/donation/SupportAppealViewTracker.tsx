"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { SupportAppealPlacement } from "@/config/donation";
import { trackUmami } from "@/lib/umami";

const VIEW_RATIO = 0.5;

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
        // `isIntersecting` alone can be true below the threshold on the first callback: the
        // ratio is what says half of the block is on screen.
        if (
          !entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= VIEW_RATIO)
        ) {
          return;
        }
        trackUmami("support_appeal_view", { placement });
        observer.disconnect();
      },
      { threshold: VIEW_RATIO }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [placement]);

  return <div ref={ref}>{children}</div>;
}
