import { pageTitle } from "@/lib/page-title";
import { InboxPage } from "@/features/tasks/views/pages";

export const metadata = pageTitle("inbox");

export default function Page() {
  return <InboxPage />;
}
