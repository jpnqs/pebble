import type { Metadata } from "next";
import { PlaceholderView } from "@/components/placeholder-view";

export const metadata: Metadata = { title: "Waiting on" };

export default function Page() {
  return <PlaceholderView view="waiting" />;
}
