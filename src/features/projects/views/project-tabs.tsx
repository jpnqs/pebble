"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const TABS = ["tasks", "notes", "decisions"] as const;
type Tab = (typeof TABS)[number];

/** Calm tabbed layout of a project page: Tasks (with waiting-on + meetings), Notes, Decisions. */
export function ProjectTabs({
  tasks,
  notes,
  decisions,
  decisionCount,
  taskActions,
}: {
  tasks: React.ReactNode;
  notes: React.ReactNode;
  decisions: React.ReactNode;
  decisionCount: number;
  /** Shown at the end of the tab row while Tasks is open (the List / Board switch). */
  taskActions?: React.ReactNode;
}) {
  const t = useTranslations("projects.page");
  const [tab, setTab] = useState<Tab>("tasks");
  const label: Record<Tab, string> = { tasks: t("tabTasks"), notes: t("tabNotes"), decisions: t("tabDecisions") };

  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <TabsList className="h-9 w-full sm:w-fit">
          {TABS.map((key) => (
            <TabsTrigger key={key} value={key} className="px-3">
              {label[key]}
              {key === "decisions" && decisionCount > 0 && (
                <span className="text-xs font-normal text-muted-foreground tabular-nums">{decisionCount}</span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
        {tab === "tasks" && taskActions && <div className="self-end sm:self-auto">{taskActions}</div>}
      </div>
      <TabsContent value="tasks">{tasks}</TabsContent>
      <TabsContent value="notes">{notes}</TabsContent>
      <TabsContent value="decisions">{decisions}</TabsContent>
    </Tabs>
  );
}
