"use client";

import { toast } from "sonner";
import { buddy } from "@/features/buddy/store";
import { logMoment } from "./actions";
import { mindful } from "./store";

/** Note a stand-up or walk: restart its timer, let Pebble cheer, save it for the rhythm dots. */
export async function logMomentWithToast(kind: "stand" | "walk", messages: { ok: string; error: string }) {
  mindful.acknowledge(kind);
  buddy.celebrate();
  toast.success(messages.ok, { duration: 2500 });
  const res = await logMoment(kind).catch(() => ({ ok: false as const }));
  if (!res.ok) toast.error(messages.error);
}
