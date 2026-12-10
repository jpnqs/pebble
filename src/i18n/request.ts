import { getRequestConfig } from "next-intl/server";

/** Supported UI locales. Add "de" here and a messages/de/ folder (same files as messages/en/) to ship German. */
export const locales = ["en"] as const;
export const defaultLocale = "en" satisfies (typeof locales)[number];

export default getRequestConfig(async () => {
  // No locale routing yet: everyone gets the default locale.
  const locale = defaultLocale;
  return {
    locale,
    messages: (await import(`../../messages/${locale}/index.ts`)).default,
  };
});
