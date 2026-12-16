import { pageTitle } from "@/lib/page-title";
import { MeetingsPage } from "@/features/meetings/pages";

export const generateMetadata = () => pageTitle("meetings");

export default function Page() {
  return <MeetingsPage />;
}
