"use client";

import { useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  readAffairNavigationSnapshot,
  resolveAffairNavigation,
  subscribeAffairNavigation,
} from "@/lib/affairs/navigation-context";

const getServerSnapshot = () => null;

export function useAffairNavigation() {
  const pathname = usePathname();
  const params = useSearchParams();
  const snapshot = useSyncExternalStore(
    subscribeAffairNavigation,
    readAffairNavigationSnapshot,
    getServerSnapshot
  );
  return resolveAffairNavigation(pathname, params, snapshot);
}
