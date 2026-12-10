import type { Metadata } from "next";
import { PlaceholderView } from "@/components/placeholder-view";

export const metadata: Metadata = { title: "This Week" };

export default function Page() {
  return <PlaceholderView view="week" />;
}
