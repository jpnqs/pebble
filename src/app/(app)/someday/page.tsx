import { pageTitle } from "@/lib/page-title";
import { SomedayPage } from "@/features/tasks/views/pages";

export const generateMetadata = () => pageTitle("someday");

export default function Page() {
  return <SomedayPage />;
}
