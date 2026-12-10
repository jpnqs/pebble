import type { Metadata } from "next";
import { MeetingsPage } from "@/features/meetings/pages";

export const metadata: Metadata = { title: "Meetings" };

export default function Page() {
  return <MeetingsPage />;
}
