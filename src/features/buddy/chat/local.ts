"use client";

import { openWidget } from "./actions";
import { buddyChat, newMessageId } from "./store";
import type { WidgetSpec } from "./widgets/types";

/**
 * Opens a widget in the chat without the AI (a /command, chip or palette command): the user's own
 * line, then a reply that carries the widget. Both are marked `local`, so they never reach Claude.
 */
export async function showWidgetInChat(text: string, spec: WidgetSpec, failedText: string) {
  buddyChat.add({ id: newMessageId(), role: "user", text, local: true });
  const widget = await openWidget(spec).catch(() => null);
  buddyChat.add(
    widget
      ? { id: newMessageId(), role: "assistant", text: "", widgets: [widget], local: true }
      : { id: newMessageId(), role: "assistant", text: failedText, failed: true, local: true },
  );
}
