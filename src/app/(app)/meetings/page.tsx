import type { Metadata } from "next";
import { PlaceholderView } from "@/components/placeholder-view";

export const metadata: Metadata = { title: "Meetings" };

export default function Page() {
  return <PlaceholderView view="meetings" />;
}
