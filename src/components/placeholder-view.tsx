import { getTranslations } from "next-intl/server";
import { ALL_NAV, type NavKey } from "@/components/shell/nav";
import { EmptyState, PageHeader } from "./page-header";

/** Temporary view for places that get real content in later phases. */
export async function PlaceholderView({ view }: { view: NavKey }) {
  const t = await getTranslations();
  const item = ALL_NAV.find((n) => n.key === view)!;
  return (
    <>
      <PageHeader title={t(`nav.${view}`)} />
      <EmptyState icon={item.icon}>{t("common.comingSoon")}</EmptyState>
    </>
  );
}
