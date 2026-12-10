import type { Metadata } from "next";
import { PlaceholderView } from "@/components/placeholder-view";

export const metadata: Metadata = { title: "Routines" };

export default function Page() {
  return <PlaceholderView view="routines" />;
}
