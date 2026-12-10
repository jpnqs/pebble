import type { Metadata } from "next";
import { TodayPage } from "@/features/tasks/views/pages";

export const metadata: Metadata = { title: "Today" };

export default function Page() {
  return <TodayPage />;
}
