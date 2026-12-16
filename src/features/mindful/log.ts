"use client";

import { toast } from "sonner";
import { buddy } from "@/features/buddy/store";
import { logMoment, unlogMoment } from "./actions";
import { mindful } from "./store";

/**
 * Note a stand-up or walk: restart its timer, let Pebble cheer, save it for the rhythm dots.
 * Undo takes the logged moment back out (its timer keeps its fresh start: the break still happened).
 */
export async function logMomentWithToast(kind: "stand" | "walk", messages: { ok: string; error: string; undo: string }) {
  mindful.acknowledge(kind);
  buddy.celebrate();
  const saving = logMoment(kind).catch(() => ({ ok: false as const }));
  toast.success(messages.ok, {
    duration: 4000,
    action: {
      label: messages.undo,
      onClick: async () => {
        const res = await saving;
        if (!res.ok) return;
        const undone = await unlogMoment(res.id).catch(() => ({ ok: false as const }));
        if (!undone.ok) toast.error(messages.error);
      },
    },
  });
  const res = await saving;
  if (!res.ok) toast.error(messages.error);
}
