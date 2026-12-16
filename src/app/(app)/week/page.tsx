import { pageTitle } from "@/lib/page-title";
import { WeekPage } from "@/features/week/views/week-page";

export const generateMetadata = () => pageTitle("week");

export default function Page({ searchParams }: PageProps<"/week">) {
  return <WeekPage searchParams={searchParams} />;
}
