import { pageTitle } from "@/lib/page-title";
import { AcceptPage } from "@/features/connections/views/accept-page";

export const metadata = pageTitle("connect");

export default function Page({ params }: PageProps<"/connect/[token]">) {
  return <AcceptPage params={params} />;
}
