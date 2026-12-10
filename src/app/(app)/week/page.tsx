import type { Metadata } from "next";
import { WeekPage } from "@/features/week/views/week-page";

export const metadata: Metadata = { title: "This Week" };

export default function Page({ searchParams }: PageProps<"/week">) {
  return <WeekPage searchParams={searchParams} />;
}
