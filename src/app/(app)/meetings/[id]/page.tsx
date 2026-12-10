import type { Metadata } from "next";
import { MeetingPage } from "@/features/meetings/pages";

export const metadata: Metadata = { title: "Meeting" };

export default function Page({ params, searchParams }: PageProps<"/meetings/[id]">) {
  return <MeetingPage params={params} searchParams={searchParams} />;
}
