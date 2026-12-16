import { pageTitle } from "@/lib/page-title";
import { MeetingsPage } from "@/features/meetings/pages";

export const metadata = pageTitle("meetings");

export default function Page() {
  return <MeetingsPage />;
}
