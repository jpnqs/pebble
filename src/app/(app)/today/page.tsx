import { pageTitle } from "@/lib/page-title";
import { TodayPage } from "@/features/tasks/views/pages";

export const generateMetadata = () => pageTitle("today");

export default function Page() {
  return <TodayPage />;
}
