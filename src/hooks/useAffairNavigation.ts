"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  bindAffairNavigationToHistory,
  readAffairNavigationEntryId,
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
  const entryId = useSyncExternalStore(
    subscribeAffairNavigation,
    readAffairNavigationEntryId,
    getServerSnapshot
  );
  const hasHistoricParams = params.has("retour") || params.has("rn");
  useEffect(() => {
    if (!hasHistoricParams) bindAffairNavigationToHistory(pathname);
  }, [pathname, hasHistoricParams, snapshot, entryId]);
  return resolveAffairNavigation(pathname, params, snapshot, entryId);
}
