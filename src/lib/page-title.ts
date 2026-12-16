import type { Metadata } from "next";
import titles from "../../messages/en/titles.json";

export type PageTitle = keyof typeof titles;

/**
 * Page `<title>` from messages/en/titles.json (the root layout adds "· Pebble"):
 * `export const metadata = pageTitle("today");`.
 *
 * Static on purpose: `generateMetadata` (even cached) makes Next's dev prerender check run the
 * signed-in layout, which trips over the session's clock. With one locale a static lookup is enough;
 * when a second locale ships, read the request's locale here instead.
 */
export function pageTitle(key: PageTitle): Metadata {
  return { title: titles[key] };
}
