"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { timelineOffer } from "../lib/timeline-view";

const TABS = ["tasks", "notes", "decisions", "timeline"] as const;
type Tab = (typeof TABS)[number];

/** Calm tabbed layout of a project page: Tasks (with waiting-on + meetings), Notes, Decisions, Timeline. */
export function ProjectTabs({
  tasks,
  notes,
  decisions,
  timeline,
  decisionCount,
  taskActions,
}: {
  tasks: React.ReactNode;
  notes: React.ReactNode;
  decisions: React.ReactNode;
  timeline: React.ReactNode;
  decisionCount: number;
  /** Shown at the end of the tab row while Tasks is open (the List / Board switch). */
  taskActions?: React.ReactNode;
}) {
  const t = useTranslations("projects.page");
  const [tab, setTab] = useState<Tab>("tasks");
  const label: Record<Tab, string> = {
    tasks: t("tabTasks"),
    notes: t("tabNotes"),
    decisions: t("tabDecisions"),
    timeline: t("tabTimeline"),
  };

  // The palette can switch to the timeline ("Show timeline", "Add phase").
  useEffect(() => {
    timelineOffer.register(() => setTab("timeline"), tab === "timeline");
  }, [tab]);
  useEffect(() => () => timelineOffer.set(null), []);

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
        {taskActions && (
          // Laid out on every tab (hidden off Tasks) so the tab row keeps its height; on phones it sits on its own line, so it collapses there instead of leaving a gap.
          <div className={cn("self-end sm:self-auto", tab !== "tasks" && "invisible max-sm:hidden")} inert={tab !== "tasks"}>
            {taskActions}
          </div>
        )}
      </div>
      <TabsContent value="tasks">{tasks}</TabsContent>
      {/* Keep text at a readable width when the page is widened for the board. */}
      <TabsContent value="notes" className="max-w-3xl">
        {notes}
      </TabsContent>
      <TabsContent value="decisions" className="max-w-3xl">
        {decisions}
      </TabsContent>
      <TabsContent value="timeline">{timeline}</TabsContent>
    </Tabs>
  );
}
