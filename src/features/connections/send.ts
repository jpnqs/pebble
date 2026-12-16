"use client";

import { toast } from "sonner";
import { getTaskHandoff, sendTask, withdrawHandoff } from "./actions";

type Messages = {
  sentRequest: string;
  withdraw: string;
  withdrawn: string;
  error: (code: string) => void;
  /** After "Withdraw" on the sent toast took the request back. */
  onWithdrawn?: () => void;
};

/**
 * Sends a task to a connection and says it's waiting for their answer, with "Withdraw" as the undo
 * while they haven't answered. Returns whether it was sent.
 */
export async function sendTaskWithToast(
  input: { taskId: string; connectionId: string; source?: "manual" | "ai"; includeNotes?: boolean },
  messages: Messages,
): Promise<boolean> {
  const res = await sendTask(input).catch(() => ({ ok: false as const, error: "failed" }));
  if (!res.ok) {
    messages.error(res.error);
    return false;
  }
  toast.success(messages.sentRequest, {
    action: {
      label: messages.withdraw,
      onClick: async () => {
        const h = await getTaskHandoff(input.taskId).catch(() => null);
        // Already answered (or gone): nothing to take back any more.
        if (!h || h.role !== "sender" || h.status !== "pending") return messages.error("not_allowed");
        if (await withdrawWithToast(h.id, messages)) messages.onWithdrawn?.();
      },
    },
  });
  return true;
}

export async function withdrawWithToast(handoffId: string, messages: Pick<Messages, "withdrawn" | "error">) {
  const res = await withdrawHandoff(handoffId).catch(() => ({ ok: false as const, error: "failed" }));
  if (!res.ok) {
    messages.error(res.error);
    return false;
  }
  toast(messages.withdrawn);
  return true;
}
