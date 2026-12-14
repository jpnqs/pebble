import type { Metadata } from "next";
import { AcceptPage } from "@/features/connections/views/accept-page";

export const metadata: Metadata = { title: "Connect" };

export default function Page({ params }: PageProps<"/connect/[token]">) {
  return <AcceptPage params={params} />;
}
