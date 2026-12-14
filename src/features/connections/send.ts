"use client";

import { toast } from "sonner";
import { sendTask, withdrawHandoff } from "./actions";

type Messages = {
  sentRequest: string;
  sentInbox: string;
  withdraw: string;
  withdrawn: string;
  error: (code: string) => void;
};

/**
 * Sends a task to a connection and says where it landed, with "Withdraw" while it's only a request.
 * Returns whether it was sent.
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
  if (res.data.delivery === "inbox") toast.success(messages.sentInbox);
  else toast.success(messages.sentRequest);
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
