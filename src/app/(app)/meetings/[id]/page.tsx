import { pageTitle } from "@/lib/page-title";
import { MeetingPage } from "@/features/meetings/pages";

export const generateMetadata = () => pageTitle("meeting");

export default function Page({ params, searchParams }: PageProps<"/meetings/[id]">) {
  return <MeetingPage params={params} searchParams={searchParams} />;
}
