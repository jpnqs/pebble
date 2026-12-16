import { pageTitle } from "@/lib/page-title";
import { ProjectsPage } from "@/features/projects/views/pages";

export const metadata = pageTitle("projects");

export default function Page() {
  return <ProjectsPage />;
}
