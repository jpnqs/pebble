import { pageTitle } from "@/lib/page-title";
import { PeoplePage } from "@/features/people/views/people-page";

export const generateMetadata = () => pageTitle("people");

export default function Page() {
  return <PeoplePage />;
}
