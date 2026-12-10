import { Settings } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { EmptyState, PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "Settings" };

export default async function Page() {
  const t = await getTranslations();
  return (
    <>
      <PageHeader title={t("nav.settings")} />
      <EmptyState icon={Settings}>{t("common.comingSoon")}</EmptyState>
    </>
  );
}
