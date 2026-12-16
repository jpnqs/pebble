"use client";

import { ArrowRight, Check, CloudOff, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";
import { Shortcut } from "@/components/shortcut";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { taskDetail } from "@/features/tasks";
import { NARROW_QUERY, useMediaQuery } from "@/features/tasks/lib/use-media-query";
import { useIsMac } from "@/lib/keyboard/use-hotkeys";
import { MicButton } from "@/components/mic-button";
import { cn } from "@/lib/utils";
import { deleteTask } from "@/server/tasks/actions";
import { deleteDecision } from "@/features/projects/actions";
import { lineToDecision, lineToTask, updateMeeting } from "../actions";
import {
  DECISION_MARKER,
  isConverted,
  isDecisionLine,
  lineAt,
  lineKind,
  linesInSelection,
  markConverted,
  markDecision,
  previewMarkdown,
  restoreLines,
} from "../lib/lines";
import { ProjectPickDialog } from "./project-pick-dialog";

const AUTOSAVE_MS = 700;
const BUTTON_PX = 28;
export const LINE_TO_TASK_KEY = "mod+enter";

type SaveState = "saved" | "dirty" | "saving" | "error";

/** A note line on its way to becoming a task or a decision. */
type Pending = { kind: "task" | "decision"; marked: string; original: string };
/** A line that became a task or decision: enough to undo it (delete it, restore the line). */
type Converted = Pending & { id: string; title: string };

/**
 * Writing-first markdown notes: a plain auto-growing textarea with debounced autosave,
 * an edit/preview toggle, and line → task (Ctrl/⌘+Enter, a "→ task" button beside the current line
 * on desktop, a toolbar button on mobile).
 */
export function NotesEditor({
  meetingId,
  initialNotes,
  onNotesChange,
}: {
  meetingId: string;
  initialNotes: string;
  /** Called with the latest text on every change (before it is saved). */
  onNotesChange?: (notes: string) => void;
}) {
  const t = useTranslations("meetings");
  // Phones turn a line into a task with the button under the notes, so the hint says "tap" there.
  const narrow = useMediaQuery(NARROW_QUERY, true);
  const shortcut = useIsMac() ? "⌘+Enter" : "Ctrl+Enter";
  const [value, setValue] = useState(initialNotes);
  // Existing notes open as readable text; a click anywhere in them switches to writing.
  const [mode, setMode] = useState<"edit" | "preview">(initialNotes.trim() ? "preview" : "edit");
  const [status, setStatus] = useState<SaveState>("saved");
  const [lineTop, setLineTop] = useState<number | null>(null);
  const [canConvert, setCanConvert] = useState(false);
  // `!decision` lines waiting for the user to pick a project for this meeting.
  const [picking, setPicking] = useState<Pending[] | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const valueRef = useRef(initialNotes);
  const savedRef = useRef(initialNotes);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // All writes of the notes run one after another, so an older save never overwrites a newer one.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const enqueue = useCallback((job: () => Promise<unknown>) => {
    queue.current = queue.current.then(job, job);
    return queue.current;
  }, []);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const text = valueRef.current;
    if (text === savedRef.current) return;
    void enqueue(async () => {
      if (text === savedRef.current) return;
      setStatus("saving");
      const res = await updateMeeting(meetingId, { notes: text }).catch(() => null);
      if (res?.ok) {
        savedRef.current = text;
        setStatus(valueRef.current === text ? "saved" : "dirty");
      } else {
        setStatus("error");
      }
    });
  }, [enqueue, meetingId]);

  // Save on leave (navigation unmounts the editor; tab close fires pagehide).
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  // Warn before closing the tab with unsaved text.
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (valueRef.current !== savedRef.current) e.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // Let the page read the latest text (e.g. for AI), even before autosave.
  useEffect(() => {
    onNotesChange?.(value);
  }, [value, onNotesChange]);

  function change(next: string) {
    valueRef.current = next;
    setValue(next);
    setStatus("dirty");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, AUTOSAVE_MS);
  }

  // ── Current line tracking (for the "→ task" button) ──

  const trackCaret = useCallback(() => {
    const el = ref.current;
    if (!el || document.activeElement !== el) return setLineTop(null);
    const range = lineAt(el.value, el.selectionStart);
    const line = el.value.slice(range.start, range.end);
    const multi = el.value.slice(el.selectionStart, el.selectionEnd).includes("\n");
    setCanConvert(multi || lineKind(line) !== null);
    setLineTop(caretLineTop(el, range.start));
  }, []);

  useLayoutEffect(() => {
    trackCaret();
  }, [value, trackCaret]);

  useEffect(() => {
    document.addEventListener("selectionchange", trackCaret);
    window.addEventListener("resize", trackCaret);
    return () => {
      document.removeEventListener("selectionchange", trackCaret);
      window.removeEventListener("resize", trackCaret);
    };
  }, [trackCaret]);

  // ── Line → task / decision ──

  function convert() {
    const el = ref.current;
    if (!el) return;
    const text = el.value;
    const ranges = linesInSelection(text, el.selectionStart, el.selectionEnd).filter(
      (r) => lineKind(text.slice(r.start, r.end)) !== null,
    );
    if (ranges.length === 0) {
      const { start, end } = lineAt(text, el.selectionStart);
      const line = text.slice(start, end);
      toast(
        isConverted(line)
          ? line.includes(DECISION_MARKER)
            ? t("notes.alreadyDecision")
            : t("notes.alreadyTask")
          : isDecisionLine(line)
            ? t("notes.emptyDecision")
            : t("notes.nothingToConvert"),
      );
      return;
    }

    const items = ranges.map((r): Pending => {
      const original = text.slice(r.start, r.end);
      const kind = lineKind(original)!;
      return { kind, original, marked: kind === "decision" ? markDecision(original) : markConverted(original) };
    });
    const first = ranges[0]!;
    const last = ranges.at(-1)!;
    // Rebuild the touched block (converted lines marked, others untouched) and insert it as one edit,
    // so the browser's own undo (Ctrl/⌘+Z) can revert the markers.
    let block = text.slice(first.start, last.end);
    for (let i = ranges.length - 1; i >= 0; i--) {
      const r = ranges[i]!;
      block = block.slice(0, r.start - first.start) + items[i]!.marked + block.slice(r.end - first.start);
    }
    el.focus();
    el.setSelectionRange(first.start, last.end);
    const native = document.execCommand?.("insertText", false, block);
    const next = native ? el.value : text.slice(0, first.start) + block + text.slice(last.end);
    if (!native) {
      valueRef.current = next;
      setValue(next);
    }
    const caret = first.start + block.length;
    requestAnimationFrame(() => el.setSelectionRange(caret, caret));
    valueRef.current = next;
    clearTimeout(timer.current);
    run(items);
  }

  /** Decision lines that waited for a project: mark them again and record them under `projectId`. */
  function convertForProject(pending: Pending[], projectId: string) {
    let next = valueRef.current;
    const found = pending.filter((p) => {
      const marked = restoreLines(next, [{ marked: p.original, original: p.marked }]);
      if (marked === next) return false;
      next = marked;
      return true;
    });
    if (found.length === 0) return;
    valueRef.current = next;
    setValue(next);
    clearTimeout(timer.current);
    run(found, projectId);
  }

  /** Saves the marked lines as tasks / decisions (with the notes), then one toast with Undo. */
  function run(items: Pending[], projectId?: string) {
    void enqueue(async () => {
      setStatus("saving");
      const created: Converted[] = [];
      const needProject: Pending[] = [];
      let failed = 0;
      for (const item of items) {
        const notes = valueRef.current;
        const res =
          item.kind === "decision"
            ? await lineToDecision(meetingId, item.original, { notes, projectId }).catch(() => null)
            : await lineToTask(meetingId, item.original, { notes }).catch(() => null);
        if (res?.ok) {
          created.push({ ...item, id: res.data.id, title: res.data.title });
          savedRef.current = notes;
        } else {
          revertLine(item.marked, item.original);
          if (res?.error === "no_project") needProject.push(item);
          else failed++;
        }
      }
      setStatus(valueRef.current === savedRef.current ? "saved" : "dirty");
      if (valueRef.current !== savedRef.current) timer.current = setTimeout(flush, AUTOSAVE_MS);

      if (failed > 0) toast.error(t("toast.error"));
      if (needProject.length > 0) {
        toast(t("notes.noProject"), {
          action: { label: t("notes.pickProject"), onClick: () => setPicking(needProject) },
        });
      }
      if (created.length > 0) announce(created);
    });
  }

  function announce(created: Converted[]) {
    const undo = { label: t("toast.undo"), onClick: () => void undoConverted(created) };
    const decisions = created.filter((c) => c.kind === "decision").length;
    if (created.length === 1) {
      const item = created[0]!;
      if (item.kind === "decision") return void toast(t("toast.decisionRecorded", { title: item.title }), { action: undo });
      return void toast(t("toast.taskCreated", { title: item.title }), {
        action: undo,
        cancel: { label: t("toast.open"), onClick: () => taskDetail.open(item.id) },
      });
    }
    const message =
      decisions === 0
        ? t("toast.tasksCreated", { count: created.length })
        : decisions === created.length
          ? t("toast.decisionsRecorded", { count: decisions })
          : t("toast.linesConverted", { tasks: created.length - decisions, decisions });
    toast(message, { action: undo });
  }

  /** Undo: deletes the tasks / decisions and puts their lines back exactly as they were. */
  async function undoConverted(items: Converted[]) {
    const results = await Promise.all(
      items.map((item) => (item.kind === "decision" ? deleteDecision(item.id) : deleteTask(item.id)).catch(() => null)),
    );
    const undone = items.filter((_, i) => results[i]?.ok);
    if (undone.length < items.length) toast.error(t("toast.error"));
    const next = restoreLines(valueRef.current, undone);
    if (next !== valueRef.current) change(next);
  }

  /** Puts a line back the way it was after a failed conversion (if the user didn't edit it since). */
  function revertLine(marked: string, original: string) {
    const next = restoreLines(valueRef.current, [{ marked, original }]);
    if (next !== valueRef.current) change(next);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.altKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      convert();
    } else if (e.key === "Enter" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      continueList(e);
    }
  }

  /** Enter inside a list item starts the next item ("- "), Enter on an empty item ends the list. */
  function continueList(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    if (el.selectionStart !== el.selectionEnd) return;
    const range = lineAt(el.value, el.selectionStart);
    if (el.selectionStart !== range.end) return;
    const line = el.value.slice(range.start, range.end);
    const m = /^(\s*)([-*+]|\d+[.)])\s+(\[[ xX→!]\]\s*)?/.exec(line);
    if (!m) return;
    e.preventDefault();
    if (line.trim() === m[0].trim()) {
      // Empty item: remove the marker instead of continuing.
      el.setSelectionRange(range.start, range.end);
      if (!document.execCommand?.("insertText", false, "")) change(el.value.slice(0, range.start) + el.value.slice(range.end));
      return;
    }
    const bullet = /\d/.test(m[2]!) ? `${Number.parseInt(m[2]!, 10) + 1}${m[2]!.slice(-1)}` : m[2] === "+" ? "+" : "-";
    const checkbox = m[3] && !/[→!]/.test(m[3]) ? "[ ] " : "";
    const insert = `\n${m[1]}${bullet} ${checkbox}`;
    if (!document.execCommand?.("insertText", false, insert)) {
      const pos = el.selectionStart;
      change(el.value.slice(0, pos) + insert + el.value.slice(pos));
      requestAnimationFrame(() => el.setSelectionRange(pos + insert.length, pos + insert.length));
    }
  }

  /** Dictation: insert each spoken phrase at the caret (keeps the browser's own undo). */
  function insertSpoken(phrase: string) {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const before = el.value.slice(0, el.selectionStart ?? el.value.length);
    const sep = before && !/\s$/.test(before) ? " " : "";
    if (!document.execCommand("insertText", false, sep + phrase)) change(el.value + sep + phrase);
  }

  const statusLabel = {
    saved: t("notes.saved"),
    dirty: t("notes.unsaved"),
    saving: t("notes.saving"),
    error: t("notes.saveError"),
  }[status];

  return (
    <section aria-label={t("notes.label")} className="space-y-2">
      <div className="flex items-center gap-2">
        <h2 className="px-1 text-sm font-medium text-muted-foreground">{t("notes.label")}</h2>
        <span
          role="status"
          aria-live="polite"
          className={cn(
            "flex items-center gap-1 text-xs text-muted-foreground/80 transition-opacity",
            status === "dirty" && "opacity-0",
            status === "error" && "text-destructive",
          )}
        >
          {status === "saving" && <Loader2 className="size-3 animate-spin" />}
          {status === "saved" && <Check className="size-3" />}
          {status === "error" && <CloudOff className="size-3" />}
          {statusLabel}
        </span>
        {mode === "edit" && (
          <MicButton onFinal={insertSpoken} continuous showLanguage size="sm" className="ml-auto" />
        )}
        <ToggleGroup
          type="single"
          size="sm"
          value={mode}
          onValueChange={(v) => {
            if (!v) return;
            if (v === "preview") flush();
            setMode(v as "edit" | "preview");
            if (v === "edit") requestAnimationFrame(() => ref.current?.focus());
          }}
          className={mode === "edit" ? undefined : "ml-auto"}
        >
          <ToggleGroupItem value="edit" className="rounded-lg px-2.5 text-xs">
            {t("notes.edit")}
          </ToggleGroupItem>
          <ToggleGroupItem value="preview" className="rounded-lg px-2.5 text-xs">
            {t("notes.preview")}
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {mode === "edit" ? (
        <div className="relative rounded-xl bg-card ring-1 ring-border/60 transition-shadow focus-within:ring-ring/50">
          <textarea
            ref={ref}
            data-meeting-notes
            value={value}
            onChange={(e) => change(e.target.value)}
            onKeyDown={onKeyDown}
            onFocus={trackCaret}
            onBlur={() => {
              flush();
              setLineTop(null);
            }}
            placeholder={narrow ? t("notes.placeholderTouch") : t("notes.placeholder", { shortcut })}
            spellCheck
            className="block field-sizing-content min-h-[45vh] w-full resize-none bg-transparent px-4 py-4 text-[15px] leading-7 outline-none placeholder:text-muted-foreground/60 md:min-h-[50vh] md:pr-24 md:pl-5"
          />
          {lineTop !== null && canConvert && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={convert}
              style={{ top: lineTop }}
              title={t("notes.toTaskHint", { shortcut })}
              className="absolute right-2 hidden h-7 items-center gap-1 rounded-lg bg-accent/80 px-2 text-xs font-medium text-accent-foreground opacity-70 transition hover:opacity-100 md:flex"
            >
              {t("notes.toTask")}
            </button>
          )}
          <div className="sticky bottom-20 flex justify-end p-2 md:hidden">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="rounded-xl"
              onPointerDown={(e) => e.preventDefault()}
              onClick={convert}
            >
              <ArrowRight /> {t("notes.toTaskLong")}
            </Button>
          </div>
        </div>
      ) : (
        <div
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("a, input")) return;
            setMode("edit");
            requestAnimationFrame(() => ref.current?.focus());
          }}
          className="min-h-40 cursor-text rounded-xl px-4 py-3 transition-colors hover:bg-muted/30 md:px-5"
        >
          {value.trim() ? (
            <div className={MARKDOWN}>
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{previewMarkdown(value)}</ReactMarkdown>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t("notes.emptyPreview")}</p>
          )}
        </div>
      )}
      {mode === "edit" && (
        <p className="hidden px-1 text-xs text-muted-foreground/80 md:flex md:items-center md:gap-1.5">
          <Shortcut keys={LINE_TO_TASK_KEY} />
          {t("notes.toTaskFooter")}
        </p>
      )}
      <ProjectPickDialog
        open={picking !== null}
        onOpenChange={(open) => !open && setPicking(null)}
        onPick={(projectId) => {
          const pending = picking ?? [];
          setPicking(null);
          convertForProject(pending, projectId);
        }}
      />
    </section>
  );
}

/** Calm markdown styles (no typography plugin installed). */
export const MARKDOWN = cn(
  "text-[15px] leading-7 break-words",
  "[&_h1]:mt-6 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-semibold [&_h1:first-child]:mt-0",
  "[&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2:first-child]:mt-0",
  "[&_h3]:mt-4 [&_h3]:mb-1 [&_h3]:font-semibold",
  "[&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6",
  "[&_li]:my-0.5 [&_li:has(>input)]:list-none [&_li>input]:mr-2 [&_li>input]:-ml-5 [&_li>input]:align-middle",
  "[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2",
  "[&_code]:rounded-md [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[0.9em]",
  "[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-muted [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground",
  "[&_hr]:my-6 [&_hr]:border-border [&_table]:my-3 [&_table]:text-sm [&_td]:border [&_td]:border-border [&_td]:px-2 [&_th]:border [&_th]:border-border [&_th]:px-2",
);

/** Top offset (px, relative to the textarea's box) of the visual line where `lineStart` begins. */
function caretLineTop(el: HTMLTextAreaElement, lineStart: number) {
  const style = window.getComputedStyle(el);
  const mirror = document.createElement("div");
  const props = [
    "boxSizing", "width", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
    "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth",
    "fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "lineHeight",
    "textTransform", "wordSpacing", "tabSize", "textIndent", "overflowWrap", "wordBreak",
  ] as const;
  for (const p of props) mirror.style[p] = style[p];
  Object.assign(mirror.style, { position: "absolute", visibility: "hidden", top: "0", left: "-9999px", whiteSpace: "pre-wrap" });
  mirror.textContent = el.value.slice(0, lineStart);
  const marker = document.createElement("span");
  marker.textContent = "​";
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  // Center the 28px button on the line.
  const lineHeight = Number.parseFloat(style.lineHeight) || BUTTON_PX;
  const top = marker.offsetTop - el.scrollTop + (lineHeight - BUTTON_PX) / 2;
  mirror.remove();
  return top;
}
