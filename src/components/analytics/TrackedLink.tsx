"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { trackUmami } from "@/lib/umami";

/**
 * Internal link that reports its click to Umami and keeps the client-side navigation.
 *
 * `data-umami-event` is not an option on a same-tab internal link: the Umami script cancels the
 * click, waits for its request, then reloads the whole page through `location.href`.
 */
export function TrackedLink({
  event,
  eventData,
  ...props
}: Omit<ComponentProps<typeof Link>, "onClick"> & {
  event: string;
  eventData?: Record<string, string>;
}) {
  return <Link {...props} onClick={() => trackUmami(event, eventData)} />;
}
