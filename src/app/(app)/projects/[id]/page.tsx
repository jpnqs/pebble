import type { Metadata } from "next";
import { ProjectPage } from "@/features/projects/views/pages";

export const metadata: Metadata = { title: "Project" };

export default function Page({ params }: PageProps<"/projects/[id]">) {
  return <ProjectPage params={params} />;
}
