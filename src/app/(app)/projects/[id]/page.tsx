import { pageTitle } from "@/lib/page-title";
import { ProjectPage } from "@/features/projects/views/pages";

export const generateMetadata = () => pageTitle("project");

export default function Page({ params }: PageProps<"/projects/[id]">) {
  return <ProjectPage params={params} />;
}
