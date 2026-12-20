"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/**
 * Renders the public header and footer everywhere but in the admin console, which has its own
 * layout (sidebar, top bar, breadcrumb). Same rule as MobileTabBar and BackToTop.
 */
export function PublicChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname.startsWith("/admin")) return null;
  return <>{children}</>;
}
