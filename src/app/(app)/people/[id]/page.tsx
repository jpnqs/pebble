import type { Metadata } from "next";
import { PersonPage } from "@/features/people/views/person-page";

export const metadata: Metadata = { title: "Person" };

export default function Page({ params }: PageProps<"/people/[id]">) {
  return <PersonPage params={params} />;
}
