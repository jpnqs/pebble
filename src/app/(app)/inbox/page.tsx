import type { Metadata } from "next";
import { InboxPage } from "@/features/tasks/views/pages";

export const metadata: Metadata = { title: "Inbox" };

export default function Page() {
  return <InboxPage />;
}
