"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import {
  saveAffairNavigation,
  type AffairNavigationContext,
} from "@/lib/affairs/navigation-context";

/** Minimal interactive island; card content and its clean anchor are rendered on the server. */
export function AffairNavigationLink({
  context,
  href,
  ...props
}: Omit<ComponentProps<typeof Link>, "href"> & {
  href: string;
  context: AffairNavigationContext;
}) {
  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onClick={(event) => {
        props.onClick?.(event);
        if (
          !event.defaultPrevented &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey &&
          event.button === 0
        ) {
          saveAffairNavigation(href, context);
        }
      }}
    />
  );
}
