import type { Metadata } from "next";
import { SomedayPage } from "@/features/tasks/views/pages";

export const metadata: Metadata = { title: "Someday" };

export default function Page() {
  return <SomedayPage />;
}
