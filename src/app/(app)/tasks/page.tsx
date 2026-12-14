import type { Metadata } from "next";
import { AllTasksPage } from "@/features/tasks/views/all-tasks-page";

export const metadata: Metadata = { title: "All tasks" };

export default function Page({ searchParams }: PageProps<"/tasks">) {
  return <AllTasksPage searchParams={searchParams} />;
}
