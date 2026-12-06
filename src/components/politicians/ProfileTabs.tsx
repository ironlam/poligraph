"use client";

import Link from "next/link";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { User, Briefcase, Vote, Wallet, FileCheck, Scale } from "lucide-react";
import { PROFILE_TABS_ANCHOR_ID, PROFILE_TAB_CHANGE_EVENT } from "./profile-tabs-anchor";

const VALID_TABS = ["profil", "carriere", "votes", "patrimoine", "factchecks", "affaires"] as const;
type TabValue = (typeof VALID_TABS)[number];
const DEFAULT_TAB: TabValue = "profil";

interface ProfileTabsProps {
  profileContent: ReactNode;
  careerContent: ReactNode;
  votesContent: ReactNode | null;
  votesHref?: string;
  patrimoineContent: ReactNode | null;
  factchecksContent: ReactNode | null;
  affairsContent: ReactNode;
  affairsCount?: number;
}

export function ProfileTabs({
  profileContent,
  careerContent,
  votesContent,
  votesHref,
  patrimoineContent,
  factchecksContent,
  affairsContent,
  affairsCount,
}: ProfileTabsProps) {
  const availableTabs = useMemo<readonly TabValue[]>(
    () =>
      VALID_TABS.filter((t) => {
        if (t === "votes" && !votesContent) return false;
        if (t === "patrimoine" && !patrimoineContent) return false;
        if (t === "factchecks" && !factchecksContent) return false;
        return true;
      }),
    [votesContent, patrimoineContent, factchecksContent]
  );

  // Identical initial value on the server and during hydration keeps the page static.
  const [tab, setTab] = useState<TabValue>(DEFAULT_TAB);

  useEffect(() => {
    function syncFromUrl() {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get("tab");
      const valid = availableTabs.includes(raw as TabValue);
      setTab(valid ? (raw as TabValue) : DEFAULT_TAB);
      if (raw && !valid) {
        params.delete("tab");
        const qs = params.toString();
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`
        );
      }
    }
    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    window.addEventListener(PROFILE_TAB_CHANGE_EVENT, syncFromUrl);
    return () => {
      window.removeEventListener("popstate", syncFromUrl);
      window.removeEventListener(PROFILE_TAB_CHANGE_EVENT, syncFromUrl);
    };
  }, [availableTabs]);

  function onTabChange(value: string) {
    const next = value as TabValue;
    setTab(next);
    const params = new URLSearchParams(window.location.search);
    if (next === DEFAULT_TAB) {
      params.delete("tab");
    } else {
      params.set("tab", next);
    }
    const qs = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`
    );
  }

  return (
    // Target of the "En bref" shortcuts. scroll-mt clears the sticky header.
    <div id={PROFILE_TABS_ANCHOR_ID} tabIndex={-1} className="scroll-mt-20 outline-none">
      <Tabs value={tab} onValueChange={onTabChange}>
        <TabsList variant="line" className="w-full justify-start">
          <TabsTrigger value="profil">
            <User className="size-4" />
            Profil
          </TabsTrigger>
          <TabsTrigger value="carriere">
            <Briefcase className="size-4" />
            Carrière
          </TabsTrigger>
          {votesContent && (
            <TabsTrigger value="votes">
              <Vote className="size-4" />
              Votes
            </TabsTrigger>
          )}
          {patrimoineContent && (
            <TabsTrigger value="patrimoine">
              <Wallet className="size-4" />
              Patrimoine
            </TabsTrigger>
          )}
          {factchecksContent && (
            <TabsTrigger value="factchecks">
              <FileCheck className="size-4" />
              Fact-checks
            </TabsTrigger>
          )}
          <TabsTrigger value="affaires">
            <Scale className="size-4" />
            Affaires
            {affairsCount != null && affairsCount > 0 && (
              <span className="ml-1 inline-flex items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 text-xs font-medium min-w-[1.25rem] h-5 px-1.5">
                {affairsCount}
              </span>
            )}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="profil">{profileContent}</TabsContent>
        <TabsContent
          value="carriere"
          forceMount
          hidden={tab !== "carriere"}
          className="data-[state=inactive]:hidden"
        >
          {careerContent}
        </TabsContent>
        {/* The votes panel is too heavy to prerender. While it is inactive, it only
            carries the link to the votes page, hidden with the panel, so the link
            stays in the served HTML without showing under the other tabs. */}
        {votesContent && (
          <TabsContent
            value="votes"
            forceMount
            hidden={tab !== "votes"}
            className="data-[state=inactive]:hidden"
          >
            {tab === "votes" && votesContent}
            {tab !== "votes" && votesHref && (
              <Link href={votesHref} prefetch={false}>
                Voir tous les votes parlementaires
              </Link>
            )}
          </TabsContent>
        )}
        {patrimoineContent && (
          <TabsContent
            value="patrimoine"
            forceMount
            hidden={tab !== "patrimoine"}
            className="data-[state=inactive]:hidden"
          >
            {patrimoineContent}
          </TabsContent>
        )}
        {factchecksContent && (
          <TabsContent
            value="factchecks"
            forceMount
            hidden={tab !== "factchecks"}
            className="data-[state=inactive]:hidden"
          >
            {factchecksContent}
          </TabsContent>
        )}
        <TabsContent
          value="affaires"
          forceMount
          hidden={tab !== "affaires"}
          className="data-[state=inactive]:hidden"
        >
          {affairsContent}
        </TabsContent>
      </Tabs>
    </div>
  );
}
