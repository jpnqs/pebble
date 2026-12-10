import type { Metadata } from "next";
import { WaitingPage } from "@/features/people/views/waiting-page";

export const metadata: Metadata = { title: "Waiting on" };

export default function Page() {
  return <WaitingPage />;
}
