import { pageTitle } from "@/lib/page-title";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { normalizeMindful } from "@/features/mindful/lib/schedule";
import { normalizeWellbeing } from "@/features/mood/lib/mood";
import { SettingsView } from "@/features/settings/settings-view";
import { getAiSettingsView } from "@/server/ai/config";
import { getUserContext } from "@/server/context";

export const generateMetadata = () => pageTitle("settings");

export default async function Page() {
  const t = await getTranslations("settings");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsLoader />
      </Suspense>
    </>
  );
}

/** Reads the session + settings at request time. */
async function SettingsLoader() {
  const { user, settings, userId } = await getUserContext();
  const ai = await getAiSettingsView(userId);
  return (
    <SettingsView
      user={{ name: user.name, email: user.email }}
      settings={{
        timezone: settings.timezone,
        weekStartsOn: settings.weekStartsOn,
        dailyCapacityMin: settings.dailyCapacityMin,
        morningRoutineTime: settings.morningRoutineTime,
        eveningRoutineTime: settings.eveningRoutineTime,
        weeklyReviewDay: settings.weeklyReviewDay,
      }}
      mindful={normalizeMindful(settings.mindful)}
      moodCheckIn={normalizeWellbeing(settings.wellbeing).checkIn}
      ai={ai}
    />
  );
}

function SettingsSkeleton() {
  return (
    <div className="space-y-6">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-48 rounded-xl" />
      ))}
    </div>
  );
}
