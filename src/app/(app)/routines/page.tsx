import { pageTitle } from "@/lib/page-title";
import { RoutinesPage } from "@/features/routines/page/routines-page";

export const generateMetadata = () => pageTitle("routines");

export default function Page() {
  return <RoutinesPage />;
}
