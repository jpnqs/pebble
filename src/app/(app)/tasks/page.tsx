import { pageTitle } from "@/lib/page-title";
import { AllTasksPage } from "@/features/tasks/views/all-tasks-page";

export const metadata = pageTitle("tasks");

export default function Page({ searchParams }: PageProps<"/tasks">) {
  return <AllTasksPage searchParams={searchParams} />;
}
