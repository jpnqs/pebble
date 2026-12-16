import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { Messages } from "next-intl";
import { defaultLocale } from "@/i18n/request";

export type PageTitle = keyof Messages["titles"];

/**
 * Page `<title>` from messages/en/titles.json (the root layout adds "· Pebble").
 * Use as `export const generateMetadata = () => pageTitle("today");`. Cached: it reads no request data.
 */
export async function pageTitle(key: PageTitle): Promise<Metadata> {
  "use cache";
  const t = await getTranslations({ locale: defaultLocale, namespace: "titles" });
  return { title: t(key) };
}
