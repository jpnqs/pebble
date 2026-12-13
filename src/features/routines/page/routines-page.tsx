/**
 * Server entry of /routines: built-in routine cards (with a quiet rhythm row) and custom checklists.
 */
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { getUserContext } from "@/server/context";
import { rhythmDays } from "../lib/rhythm";
import { BUILTIN_KEYS } from "../lib/steps";
import { getRoutineHistory, listCustomRoutines } from "../queries";
import { RoutinesView, type RoutineListItem } from "./routines-view";

export async function RoutinesPage() {
  const t = await getTranslations();
  return (
    <>
      <PageHeader title={t("nav.routines")} subtitle={t("routines.page.subtitle")} />
      <Suspense fallback={<RoutinesSkeleton />}>
        <RoutinesData />
      </Suspense>
    </>
  );
}

const MINDFUL_KEYS = ["breathe", "stand", "walk"];

async function RoutinesData() {
  const ctx = await getUserContext();
  const [history, custom] = await Promise.all([getRoutineHistory(ctx), listCustomRoutines(ctx)]);
  const item = (key: string): Pick<RoutineListItem, "lastRun" | "rhythm"> => {
    // The Breathe card's dots count every mindful moment: breaths, stand-ups and walks.
    const keys = key === "breathe" ? MINDFUL_KEYS : [key];
    const last = keys.map((k) => history.last.get(k)).filter((d): d is string => Boolean(d)).sort().at(-1);
    return {
      lastRun: last ?? null,
      rhythm: rhythmDays(ctx.today, keys.flatMap((k) => history.marks.get(k) ?? [])),
    };
  };

  return (
    <RoutinesView
      today={ctx.today}
      settings={{
        morningTime: ctx.settings.morningRoutineTime.slice(0, 5),
        eveningTime: ctx.settings.eveningRoutineTime.slice(0, 5),
        weeklyReviewDay: ctx.settings.weeklyReviewDay,
      }}
      builtins={BUILTIN_KEYS.map((key) => ({ key, ...item(key) }))}
      custom={custom.map((r) => ({
        routine: { id: r.id, name: r.name, steps: r.steps, weekdays: r.weekdays, time: r.time?.slice(0, 5) ?? null, active: r.active },
        ...item(r.id),
      }))}
    />
  );
}

function RoutinesSkeleton() {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="h-40 animate-pulse rounded-2xl bg-muted/60" />
      ))}
    </div>
  );
}
