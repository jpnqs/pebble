"use client";

import { Check, ChevronDown, CornerDownLeft, Folder, GanttChart, Send, Sparkles, User } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Shortcut } from "@/components/shortcut";
import { MicButton } from "@/components/mic-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { AiErrorCode } from "@/lib/ai/models";
import { todayIn } from "@/lib/dates";
import type { Placement } from "@/lib/tasks/placement";
import { cn } from "@/lib/utils";
import { sendTask } from "@/features/connections/actions";
import { useConnectionError } from "@/features/connections/components/shared";
import { createTask, deleteTask, setFocus, setTaskPhase } from "@/server/tasks/actions";
import { interpretQuickAdd, listQuickAddOptions, type QuickAddOptionsData, type QuickAddPerson } from "./actions";
import type { AiDraft } from "./ai-draft";
import { AiReview, AiThinking, withViewDefaults } from "./ai-review";
import { applySuggestion, filterOptions, findTrigger, formatPhaseToken, type Trigger } from "./autocomplete";
import { buildCreateInput, phaseSuggestions } from "./build-input";
import { CheatSheet } from "./cheat-sheet";
import { HighlightInput } from "./highlight-input";
import { useQuickAddLabels } from "./labels";
import { parseQuickAdd } from "./parse";
import { PreviewChips } from "./preview-chips";
import { pickRecipient } from "./recipient";
import { loadRecents, recallStep, saveRecent } from "./recents";
import { closeQuickAdd, effectiveDefaults, openQuickAdd, useQuickAddState, type QuickAddDefaults } from "./store";
import { AddedToast, placeHref } from "./added-toast";
import { spokenToQuickAdd } from "./voice";
import { buddy } from "@/features/buddy/store";
import { TITLE_MAX } from "@/features/tasks/lib/model";
import { useTaskErrorMessage } from "@/features/tasks/use-task-error";

// Last known options, so reopening is instant; refreshed in the background on every open.
let cachedOptions: QuickAddOptionsData | null = null;

function useOptions(open: boolean) {
  const [options, setOptions] = useState(cachedOptions);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    listQuickAddOptions()
      .then((data) => {
        cachedOptions = data;
        if (alive) setOptions(data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open]);
  return options;
}

const AI_PREF_KEY = "pebble:quick-add-ai";
/** Quiet time before dictation stops: opened by voice (then adds on its own) / mic tapped. */
const VOICE_SILENCE_MS = 2500;
const DICTATION_SILENCE_MS = 6000;

/** Per-device choice to let Claude interpret quick add (on by default once a key is saved). */
function useAiPreference() {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(AI_PREF_KEY) !== "off";
    } catch {
      return true;
    }
  });
  const set = (next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(AI_PREF_KEY, next ? "on" : "off");
    } catch {}
  };
  return [on, set] as const;
}

type AiState =
  | { status: "idle" }
  | { status: "thinking"; text: string }
  | { status: "review"; text: string; drafts: AiDraft[] };

/** Mounted once in the app shell: renders the quick-add dialog. Owned by quick-add. */
export function QuickAddHost() {
  const state = useQuickAddState();
  const t = useTranslations("quickAdd");
  const options = useOptions(state.open);

  return (
    <Dialog open={state.open} onOpenChange={(open) => !open && closeQuickAdd()}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "top-[14vh] w-full max-w-[calc(100%-2rem)] translate-y-0 gap-0 overflow-hidden rounded-2xl p-0 shadow-xl sm:max-w-xl",
          "data-open:slide-in-from-top-2",
          // Mobile: a full-width sheet from the top.
          "max-sm:top-0 max-sm:max-w-full max-sm:rounded-t-none max-sm:data-open:slide-in-from-top-4",
        )}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">{t("title")}</DialogTitle>
        <DialogDescription className="sr-only">{t("description")}</DialogDescription>
        {state.open && (
          <QuickAddForm
            key={state.session}
            prefill={state.prefill}
            defaults={effectiveDefaults(state.defaults)}
            keepOpen={state.keepOpen}
            voice={state.voice}
            options={options}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Pasted or dictated line breaks become spaces outside AI mode. */
function oneLine(value: string) {
  return value.replace(/\s*\n\s*/g, " ");
}

type Suggestion = QuickAddPerson & {
  kind: "project" | "person" | "phase";
  /** For a phase: its project's name, shown as "Project › Phase", and the `#project-phase` token to insert. */
  projectName?: string;
  token?: string;
};

function QuickAddForm({
  prefill,
  defaults,
  keepOpen,
  voice,
  options,
}: {
  prefill: string;
  defaults: QuickAddDefaults;
  keepOpen: boolean;
  voice: boolean;
  options: QuickAddOptionsData | null;
}) {
  const t = useTranslations("quickAdd");
  const tAi = useTranslations("ai");
  const errorMessage = useTaskErrorMessage();
  const router = useRouter();
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const [text, setText] = useState(prefill);
  const [caret, setCaret] = useState(prefill.length);
  const [active, setActive] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [cheatOpen, setCheatOpen] = useState(false);
  const [added, setAdded] = useState(0);
  const [interim, setInterim] = useState("");
  // ↑/↓ in an empty field walk through this device's last entries (-1 = your own text).
  const [recents, setRecents] = useState(loadRecents);
  const [recall, setRecall] = useState(-1);
  // Enter with only dates, #projects or @people: say what's missing instead of doing nothing.
  const [needsWords, setNeedsWords] = useState(false);
  // Opened by voice: add the task as soon as you stop talking (undo is in the toast).
  const autoSubmitRef = useRef(voice);
  const submitRef = useRef<(stayOpen: boolean) => Promise<void>>(async () => {});
  const textRef = useRef(text);
  useEffect(() => {
    textRef.current = text;
  });

  const [fallbackToday] = useState(() => todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone));
  const today = options?.today ?? fallbackToday;
  const weekStartsOn = options?.weekStartsOn ?? 1;
  const labels = useQuickAddLabels(today);

  const parsed = useMemo(() => parseQuickAdd(text, { today, weekStartsOn }), [text, today, weekStartsOn]);

  // ── AI (the user's own Anthropic key) ──
  const [aiPref, setAiPref] = useAiPreference();
  const aiMode = Boolean(options?.ai) && aiPref;
  /** Line breaks only mean something to Claude; plain quick add keeps one line (it still wraps). */
  function toggleAi() {
    if (aiPref && /\n/.test(text)) setText(oneLine(text));
    setAiPref(!aiPref);
  }
  const [ai, setAi] = useState<AiState>({ status: "idle" });
  // A result belongs to the text it was made from; editing the text drops it.
  const aiView: AiState = ai.status !== "idle" && ai.text !== text ? { status: "idle" } : ai;
  const aiRun = useRef(0);
  const built = useMemo(
    () => buildCreateInput(parsed, defaults, options?.projects, options?.phases ?? []),
    [parsed, defaults, options],
  );
  // `@name` of a connected Pebble user sends the task to their Inbox; `!@name` keeps it private.
  const recipient = useMemo(() => pickRecipient(parsed, options?.people ?? []), [parsed, options]);
  const showConnectionError = useConnectionError();

  // Autocomplete for the #/@ word under the caret.
  const trigger: Trigger | null = dismissedAt === caret ? null : findTrigger(text, caret);
  const suggestions: Suggestion[] = useMemo(() => {
    if (!trigger || !options) return [];
    const source = trigger.kind === "project" ? options.projects : options.people;
    const list: Suggestion[] = filterOptions(source, trigger.query).map((o) => ({ ...o, kind: trigger.kind }));
    // `#project-…`: that project's phases. After a separator they come first; on a bare project name after it.
    const phases: Suggestion[] =
      trigger.kind === "project"
        ? phaseSuggestions(options.projects, options.phases ?? [], trigger.query).map(({ project, phase }) => ({
            id: phase.id,
            name: phase.name,
            kind: "phase",
            projectName: project.name,
            token: formatPhaseToken(project.name, phase.name),
          }))
        : [];
    // Hide a project that is exactly what's typed already.
    const rest = list.filter((s) => s.name.toLowerCase() !== trigger.query.toLowerCase());
    if (phases.length === 0) return list.length === 1 && rest.length === 0 ? [] : list;
    return /[\s\-_]/.test(trigger.query) ? [...phases, ...rest].slice(0, 8) : [...rest, ...phases].slice(0, 8);
  }, [trigger, options]);
  const showSuggestions = suggestions.length > 0;
  const activeIndex = Math.min(active, suggestions.length - 1);

  // Focus with the caret at the end (also after the palette closes and returns focus).
  useEffect(() => {
    const focus = () => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    };
    focus();
    const id = setTimeout(focus, 30);
    return () => clearTimeout(id);
  }, []);

  function updateCaret() {
    const el = inputRef.current;
    if (el) setCaret(el.selectionStart ?? el.value.length);
  }

  function accept(s: Suggestion) {
    if (!trigger) return;
    const next = applySuggestion(text, trigger, s.name, s.token);
    setText(next.text);
    setCaret(next.caret);
    setActive(0);
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(next.caret, next.caret));
  }

  function remember(entry: string) {
    setRecents(saveRecent(entry));
    setRecall(-1);
  }

  async function submit(stayOpen: boolean) {
    if (!parsed.title) {
      if (text.trim()) setNeedsWords(true);
      return;
    }
    // Keep the text to shorten instead of failing on the server.
    if (parsed.title.length > TITLE_MAX) return void toast.error(t("toast.tooLong", { max: TITLE_MAX }));
    const source = text;
    const task = built;
    const to = recipient;
    remember(source);

    if (stayOpen) {
      setText("");
      setCaret(0);
      setAdded((n) => n + 1);
      inputRef.current?.focus();
    } else {
      closeQuickAdd();
    }

    const res = await createTask(task.input);
    if (!res.ok) {
      toast.error(t("toast.error"), {
        description: res.code === "unknown" ? undefined : errorMessage(res),
        action: { label: t("toast.retry"), onClick: () => openQuickAdd(source, defaults) },
      });
      return;
    }
    let focusLimited = false;
    if (task.focus) {
      const f = await setFocus(res.data.id, true);
      focusLimited = !f.ok && f.code === "focus_limit";
    }
    if (task.phaseId) {
      const phased = await setTaskPhase(res.data.id, task.phaseId);
      if (!phased.ok) toast.error(t("toast.phaseError", { phase: task.phaseName ?? "" }));
    }
    const where = task.phaseName ? `${task.projectName} › ${task.phaseName}` : task.projectName;
    let message = focusLimited ? t("toast.focusLimit") : labels.added(task.placement, where);
    if (to.sendTo) {
      const sent = await sendTask({ taskId: res.data.id, connectionId: to.sendTo.connectionId }).catch(() => ({
        ok: false as const,
        error: "failed",
      }));
      if (sent.ok) message = t("toast.sentTo", { name: to.sendTo.name });
      else showConnectionError(sent.error);
      if (to.extra.length) toast(t("toast.onlyOne", { name: to.sendTo.name }));
    }
    // Undo deletes the task, which also withdraws a request that's still waiting for an answer.
    announce(res.data.id, task.placement, message);
    if (to.blocked.length) toast(t("toast.notTaking", { names: to.blocked.join(", "), count: to.blocked.length }));
  }

  /** "Added to Today · Undo · Open" toast for one new task. */
  function announce(id: string, placement: Placement, message: string) {
    toast.custom(
      (toastId) => (
        <AddedToast
          message={message}
          undoLabel={t("toast.undo")}
          openLabel={t("toast.open")}
          onUndo={async () => {
            toast.dismiss(toastId);
            const del = await deleteTask(id);
            if (del.ok) toast(t("toast.undone"));
            else toast.error(t("toast.undoError"));
          }}
          onOpen={() => {
            toast.dismiss(toastId);
            router.push(`${placeHref(placement)}?task=${id}`);
          }}
        />
      ),
      { duration: 5000 },
    );
  }

  function aiError(error: AiErrorCode) {
    const fixInSettings = error === "no_key" || error === "disabled" || error === "invalid_key" || error === "model_unavailable";
    toast.error(
      tAi(`errors.${error}`),
      fixInSettings
        ? {
            action: {
              label: tAi("openSettings"),
              onClick: () => {
                closeQuickAdd();
                router.push("/settings#ai");
              },
            },
          }
        : undefined,
    );
  }

  /** Sends the note to Claude and shows the suggested tasks for review. Creates nothing yet. */
  async function interpret() {
    const source = textRef.current;
    if (!source.trim() || aiView.status === "thinking") return;
    const run = ++aiRun.current;
    setAi({ status: "thinking", text: source });
    const res = await buddy.think(interpretQuickAdd(source)).catch(() => ({ ok: false as const, error: "failed" as const }));
    if (run !== aiRun.current) return;
    if (!res.ok) {
      setAi({ status: "idle" });
      aiError(res.error);
      return;
    }
    setAi({ status: "review", text: source, drafts: res.data.map((d) => withViewDefaults(d, defaults)) });
  }

  async function addDrafts(stayOpen: boolean) {
    if (aiView.status !== "review" || aiView.drafts.length === 0) return;
    const { drafts, text: source } = aiView;
    setAi({ status: "idle" });
    remember(source);
    if (stayOpen) {
      setText("");
      setCaret(0);
      setAdded((n) => n + drafts.length);
      inputRef.current?.focus();
    } else {
      closeQuickAdd();
    }

    const ids: string[] = [];
    for (const draft of drafts) {
      const res = await createTask(draft.input);
      if (!res.ok) {
        toast.error(t("toast.error"), {
          description: res.code === "unknown" ? undefined : errorMessage(res),
          action: { label: t("toast.retry"), onClick: () => openQuickAdd(source, defaults) },
        });
        break;
      }
      ids.push(res.data.id);
    }
    if (ids.length === 1) {
      const draft = drafts[0]!;
      announce(ids[0]!, draft.input.placement, labels.added(draft.input.placement, draft.projectName));
    } else if (ids.length > 1) {
      toast(t("ai.addedMany", { count: ids.length }), {
        duration: 6000,
        action: {
          label: t("toast.undo"),
          onClick: async () => {
            const results = await Promise.all(ids.map((id) => deleteTask(id)));
            if (results.every((r) => r.ok)) toast(t("toast.undone"));
            else toast.error(t("toast.undoError"));
          },
        },
      });
    }
  }

  const interpretRef = useRef(interpret);
  useEffect(() => {
    submitRef.current = submit;
    interpretRef.current = interpret;
  });

  function appendSpoken(phrase: string) {
    // Claude reads plain speech best; the shorthand conversion is for the typed syntax.
    const spoken = aiMode ? phrase.trim() : spokenToQuickAdd(phrase);
    const next = `${textRef.current.trimEnd()} ${spoken}`.trim();
    textRef.current = next;
    setText(next);
    setCaret(next.length);
    setActive(0);
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(next.length, next.length));
  }

  function onSpeechEnd() {
    if (!autoSubmitRef.current) return;
    autoSubmitRef.current = false;
    // Let the last phrase render (and parse) before adding.
    // With Claude on, show its suggestions instead of adding right away.
    if (textRef.current.trim()) {
      setTimeout(() => void (aiMode ? interpretRef.current() : submitRef.current(keepOpen)), 450);
    }
  }

  function recallEntry(dir: 1 | -1) {
    const next = recallStep(text, recall, recents, dir);
    if (next === null) return false;
    const value = next < 0 ? "" : recents[next]!;
    setRecall(next);
    setText(value);
    setCaret(value.length);
    setNeedsWords(false);
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(value.length, value.length));
    return true;
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return;
    if (showSuggestions) {
      if (e.key === "ArrowDown" || (e.key === "n" && e.ctrlKey)) {
        e.preventDefault();
        setActive((activeIndex + 1) % suggestions.length);
        return;
      }
      if (e.key === "ArrowUp" || (e.key === "p" && e.ctrlKey)) {
        e.preventDefault();
        setActive((activeIndex - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        accept(suggestions[activeIndex]!);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setDismissedAt(caret);
        return;
      }
    }
    // Recents: only from an empty (or just recalled, unedited) field, and never while reviewing.
    const plainArrow = !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey;
    if (plainArrow && aiView.status === "idle" && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      if (recallEntry(e.key === "ArrowUp" ? 1 : -1)) {
        e.preventDefault();
        return;
      }
    }
    if (options?.ai && e.key === "i" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      toggleAi();
      return;
    }
    if (e.key === "Escape" && aiView.status !== "idle") {
      // Back to editing instead of closing the dialog.
      e.preventDefault();
      e.stopPropagation();
      aiRun.current++;
      setAi({ status: "idle" });
      return;
    }
    if (e.key === "Enter") {
      // Writing a longer note for Claude: Shift+Enter starts a new line.
      if (aiMode && aiView.status === "idle" && e.shiftKey && !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      if (aiView.status === "review") void addDrafts(e.shiftKey || keepOpen);
      else if (aiMode && !(e.ctrlKey || e.metaKey)) void interpret();
      else void submit(e.shiftKey || keepOpen);
    }
  }

  return (
    // min-w-0: the dialog is a grid, and a long placeholder (AI mode) would otherwise widen this past the
    // dialog's edge and clip the controls at the end of the line (the mic).
    <div className="flex min-w-0 flex-col">
      {/* Desktop: controls sit at the end of the first line. Phones: they move to a roomy toolbar at the bottom. */}
      <div className="flex items-start gap-2 pr-2 max-sm:contents">
        <HighlightInput
          inputRef={inputRef}
          value={text}
          tokens={aiMode ? [] : parsed.tokens}
          placeholder={aiMode ? t("ai.placeholder") : keepOpen ? t("placeholderKeepOpen") : t("placeholder")}
          aria-label={t("title")}
          aria-autocomplete="list"
          aria-expanded={showSuggestions}
          aria-controls="quick-add-suggestions"
          aria-activedescendant={showSuggestions ? `quick-add-s-${activeIndex}` : undefined}
          role="combobox"
          enterKeyHint="done"
          onChange={(e) => {
            autoSubmitRef.current = false;
            setText(aiMode ? e.target.value : oneLine(e.target.value));
            setCaret(e.target.selectionStart ?? e.target.value.length);
            setActive(0);
            setDismissedAt(null);
            setNeedsWords(false);
            setRecall(-1);
          }}
          onSelect={updateCaret}
          onKeyDown={onKeyDown}
        />
        <div className="flex shrink-0 items-center gap-2 sm:h-13 max-sm:order-[90] max-sm:border-t max-sm:px-3 max-sm:py-2.5">
        <AnimatePresence>
          {added > 0 && (
            <motion.span
              key={added}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: [0.4, 1.15, 1], opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
              className="flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"
            >
              <Check className="size-3" />
              {t("addedCount", { count: added })}
            </motion.span>
          )}
        </AnimatePresence>
        {options?.ai && (
          <button
            type="button"
            onClick={() => {
              toggleAi();
              inputRef.current?.focus();
            }}
            aria-pressed={aiPref}
            aria-label={t("ai.toggle")}
            title={aiPref ? t("ai.toggleOn") : t("ai.toggleOff")}
            className={cn(
              "flex shrink-0 items-center justify-center gap-1.5 rounded-lg transition-[color,background-color,transform] outline-none focus-visible:ring-2 focus-visible:ring-ring/40 sm:size-8",
              "max-sm:h-11 max-sm:rounded-xl max-sm:px-3.5 max-sm:text-sm max-sm:font-medium max-sm:active:scale-95",
              aiPref
                ? "bg-primary/15 text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground max-sm:bg-muted/60",
            )}
          >
            <Sparkles className="size-4" />
            <span className="sm:hidden">{t("ai.short")}</span>
          </button>
        )}
        {/* Keeps listening through pauses; stops after a few quiet seconds (sooner when opened by voice,
            which then adds or asks Claude on its own). */}
        <MicButton
          onFinal={appendSpoken}
          onInterim={setInterim}
          onEnd={onSpeechEnd}
          autoStart={voice}
          continuous
          silenceMs={voice ? VOICE_SILENCE_MS : DICTATION_SILENCE_MS}
          size="touch"
        />
        <Button
          className="ml-auto h-11 shrink-0 rounded-xl px-5 text-base sm:hidden"
          // Only tokens still enables it: tapping shows the "add a few words" hint instead.
          disabled={aiView.status === "thinking" || (aiView.status !== "review" && !text.trim())}
          onClick={() => {
            if (aiView.status === "review") void addDrafts(keepOpen);
            else if (aiMode) void interpret();
            else void submit(keepOpen);
          }}
        >
          {aiMode && aiView.status !== "review" ? <Sparkles /> : null}
          {t("add")}
        </Button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {needsWords && !parsed.title && (
          <motion.p
            key="needs-words"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden px-4 pb-2 text-sm text-muted-foreground"
            role="status"
          >
            {t("needsWords")}
          </motion.p>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {interim && (
          <motion.p
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden px-4 pb-2 text-sm text-muted-foreground italic"
            aria-live="polite"
          >
            {interim}…
          </motion.p>
        )}
      </AnimatePresence>

      {showSuggestions && (
        <ul
          id="quick-add-suggestions"
          role="listbox"
          aria-label={t("suggestions.label")}
          className="mx-2 mb-2 overflow-hidden rounded-xl border bg-popover p-1"
        >
          <li className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground" role="presentation">
            {trigger?.kind !== "project"
              ? t("suggestions.people")
              : suggestions.every((s) => s.kind === "phase")
                ? t("suggestions.phasesOf", { project: suggestions[0]!.projectName ?? "" })
                : suggestions.some((s) => s.kind === "phase")
                  ? t("suggestions.projectsAndPhases")
                  : t("suggestions.projects")}
          </li>
          {suggestions.map((s, i) => {
            const Icon = s.kind === "project" ? Folder : s.kind === "phase" ? GanttChart : User;
            return (
              <li
                key={s.id}
                id={`quick-add-s-${i}`}
                role="option"
                aria-selected={i === activeIndex}
                onMouseDown={(e) => {
                  e.preventDefault();
                  accept(s);
                }}
                onMouseMove={() => setActive(i)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm max-sm:py-2.5 max-sm:text-base",
                  i === activeIndex && "bg-accent text-accent-foreground",
                )}
              >
                <Icon className="size-3.5 text-muted-foreground" />
                <span className="flex-1 truncate">
                  {s.kind === "phase" && <span className="text-muted-foreground">{s.projectName} › </span>}
                  {s.name}
                </span>
                {s.kind === "person" && s.connection?.canSend && trigger?.prefix === "@" && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Send className="size-3" />
                    {t("suggestions.sends")}
                  </span>
                )}
                {i === activeIndex && <CornerDownLeft className="size-3 text-muted-foreground" />}
              </li>
            );
          })}
        </ul>
      )}

      {aiView.status === "thinking" ? (
        <AiThinking />
      ) : aiView.status === "review" ? (
        <AiReview
          drafts={aiView.drafts}
          labels={labels}
          onRemove={(index) => {
            setAi({ ...aiView, drafts: aiView.drafts.filter((_, i) => i !== index) });
            inputRef.current?.focus();
          }}
        />
      ) : (
        !aiMode && <PreviewChips parsed={parsed} built={built} defaults={defaults} labels={labels} recipient={recipient} />
      )}

      <div className="flex items-center gap-3 border-t bg-muted/40 px-4 py-2 text-xs text-muted-foreground max-sm:order-[95]">
        <button
          type="button"
          onClick={() => setCheatOpen((o) => !o)}
          className="flex min-w-0 items-center gap-1 rounded-md text-left outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
          aria-expanded={cheatOpen}
        >
          <ChevronDown className={cn("size-3 shrink-0 transition-transform", cheatOpen && "rotate-180")} />
          <span className="truncate">
            {cheatOpen ? t("hideSyntax") : aiMode ? t("ai.hint") : keepOpen ? t("capturing") : t("hint")}
          </span>
        </button>
        {aiMode ? (
          <span className="ml-auto hidden shrink-0 items-center gap-3 sm:flex">
            {aiView.status === "review" ? (
              <>
                <span className="flex items-center gap-1">
                  <Shortcut keys="enter" /> {t("ai.keys.addAll", { count: aiView.drafts.length })}
                </span>
                <span className="flex items-center gap-1">
                  <Shortcut keys="escape" /> {t("ai.keys.edit")}
                </span>
              </>
            ) : (
              <>
                <span className="flex items-center gap-1">
                  <Shortcut keys="enter" /> {t("ai.keys.interpret")}
                </span>
                <span className="flex items-center gap-1">
                  <Shortcut keys="shift+enter" /> {t("ai.keys.newLine")}
                </span>
                <span className="flex items-center gap-1">
                  <Shortcut keys="mod+enter" /> {t("ai.keys.addPlain")}
                </span>
              </>
            )}
          </span>
        ) : (
          <span className="ml-auto hidden shrink-0 items-center gap-3 sm:flex">
            <span className="flex items-center gap-1">
              <Shortcut keys="enter" /> {keepOpen ? t("keys.addKeepOpen") : t("keys.add")}
            </span>
            {!keepOpen && (
              <span className="flex items-center gap-1">
                <Shortcut keys="shift+enter" /> {t("keys.addKeepOpen")}
              </span>
            )}
            <span className="flex items-center gap-1">
              <Shortcut keys="escape" /> {t("keys.close")}
            </span>
          </span>
        )}
      </div>
      <div className="max-sm:order-[96]">
        <AnimatePresence initial={false}>{cheatOpen && <CheatSheet />}</AnimatePresence>
      </div>
    </div>
  );
}
