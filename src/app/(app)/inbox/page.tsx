import { pageTitle } from "@/lib/page-title";
import { InboxPage } from "@/features/tasks/views/pages";

export const generateMetadata = () => pageTitle("inbox");

export default function Page() {
  return <InboxPage />;
}
