import { pageTitle } from "@/lib/page-title";
import { WaitingPage } from "@/features/people/views/waiting-page";

export const metadata = pageTitle("waiting");

export default function Page() {
  return <WaitingPage />;
}
