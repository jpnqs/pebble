/**
 * The chat's `show` tool, pure part: its input (`widget` = the widget kind) becomes a `WidgetSpec`,
 * and at most MAX_WIDGETS are shown per reply.
 */
import { widgetSpec, type WidgetSpec } from "./types";

export const MAX_WIDGETS = 2;

export function parseShowInput(raw: unknown): { ok: true; spec: WidgetSpec } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Send a widget." };
  const { widget, ...rest } = raw as Record<string, unknown>;
  const spec = widgetSpec.safeParse({ ...rest, kind: widget });
  if (!spec.success) return { ok: false, error: "Unknown widget. Use one from the list." };
  return { ok: true, spec: spec.data };
}

export const canShowAnother = (shown: number) => shown < MAX_WIDGETS;
