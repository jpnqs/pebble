import { pageTitle } from "@/lib/page-title";
import { PersonPage } from "@/features/people/views/person-page";

export const generateMetadata = () => pageTitle("person");

export default function Page({ params }: PageProps<"/people/[id]">) {
  return <PersonPage params={params} />;
}
