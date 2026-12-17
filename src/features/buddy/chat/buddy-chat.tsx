"use client";

import {
  AlertCircle,
  ArrowUp,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Circle,
  CircleDot,
  FolderOpen,
  Flag,
  GanttChart,
  Gavel,
  Heart,
  Layers,
  MoveHorizontal,
  NotebookPen,
  Pencil,
  Plus,
  RotateCcw,
  Star,
  StarOff,
  Square,
  SquarePen,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Fragment, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MicButton } from "@/components/mic-button";
import { useAiAvailable } from "@/components/ai/use-ai-available";
import { useAiErrorToast } from "@/components/ai/use-ai-error";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { NARROW_QUERY, useHydrated, useMediaQuery } from "@/features/tasks/lib/use-media-query";
import { taskDetail } from "@/features/tasks/use-task-detail";
import { modelLabel } from "@/lib/ai/models";
import { costOf, formatCost, pricedAs, PRICES_AS_OF } from "@/lib/ai/pricing";
import { formatDay, todayIn } from "@/lib/dates";
import type { Placement } from "@/lib/tasks/placement";
import { cn } from "@/lib/utils";
import { buddy } from "../store";
import { streamBuddyMessage } from "./stream";
import { getSinceLastTime } from "./actions";
import { applyChanges } from "./apply";
import { isSlash, matchCommands, parseSlash, SLASH_COMMANDS } from "./commands";
import { showWidgetInChat } from "./local";
import type { WidgetSpec } from "./widgets/types";
import type { ChatChange, ChatRef } from "./lib";
import { liveText, MESSAGE_CHARS } from "./lib";
import { buddyChat, historyOf, latestOpenChanges, newMessageId, useBuddyChat, type ChatMessage } from "./store";
import { openedAfterGap, sinceStarter, type Starter } from "./starter";
import { useKeyboard } from "./use-keyboard";
import { ChatWidget } from "./widgets/view";

/** The day the chat was last opened on this device (for the "since last time" starter). */
const OPENED_KEY = "pebble:buddy-chat-opened";

/** Starters that fit the time of day (keys under `buddy.chat.suggestions`). */
function suggestionsFor(hour: number) {
  if (hour >= 5 && hour < 11) return ["planDay", "today", "waiting", "overdue"] as const;
  if (hour >= 17 || hour < 5) return ["doneToday", "tomorrow", "waiting", "overdue"] as const;
  return ["leftToday", "waiting", "overdue", "tomorrow"] as const;
}

/** Widgets the empty chat offers directly (keys under `buddy.chat.widgetChips`). */
const WIDGET_CHIPS: { key: "week" | "done" | "waiting"; spec: WidgetSpec }[] = [
  { key: "week", spec: { kind: "week_load", week: "this" } },
  { key: "done", spec: { kind: "done", days: 7 } },
  { key: "waiting", spec: { kind: "waiting" } },
];

/** Tools with a status line under `buddy.chat.using`. */
const TOOL_STATUS = new Set(["tasks", "find", "details", "propose", "show"]);

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
/** Pulled this far down (px), or flicked, the phone sheet closes. */
const SWIPE_CLOSE = 110;
/** Within this distance of the bottom (px), the list follows new text. */
const STICK = 80;
/** Undo for changes applied in this page visit, by message id. */
const undos = new Map<string, () => Promise<void>>();

/**
 * Chat with the buddy: questions about the plan, and changes it suggests for the user to apply.
 * Opened from the buddy's bubble, the palette or `B`. Mounted once in the app shell.
 */
export function BuddyChat() {
  const t = useTranslations("buddy.chat");
  const tAi = useTranslations("ai");
  const aiError = useAiErrorToast();
  const router = useRouter();
  const ai = useAiAvailable();
  const { open, pending, messages, draft } = useBuddyChat();
  const hydrated = useHydrated();
  const desktop = !useMediaQuery(NARROW_QUERY, true);
  const input = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  /** Follow new text only while the user is reading the end, not when they scrolled up. */
  const stick = useRef(true);
  const phone = hydrated && open && !desktop;
  const keys = useKeyboard(phone);
  const typing = (keys?.keyboard ?? 0) > 80;
  /** Swipe down on the phone sheet's handle to close it. */
  const [pull, setPull] = useState(0);
  const drag = useRef<{ y: number; at: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  /** The reply being written: shown as it streams, saved to the chat when it's finished. */
  const [live, setLive] = useState<{ text: string; tool: string | null } | null>(null);
  const stopper = useRef<AbortController | null>(null);
  /** The /command list: highlighted row, and closed with Esc until the text changes. */
  const [slashPick, setSlashPick] = useState(0);
  const [slashClosed, setSlashClosed] = useState(false);
  /** Mood goes to Pebble only for the next message, and only if ticked here. */
  const [shareMood, setShareMood] = useState(false);
  /** Ctrl+Enter applies this card, Esc skips it. */
  const openCard = latestOpenChanges(messages);
  const cards = useChangeActions();

  // Opened after a gap (last opened before today on this device): offer one "since last time" starter,
  // counted on the server from data already there. Nothing reaches Claude unless the user sends it.
  const [starter, setStarter] = useState<Starter | null>(null);
  useEffect(() => {
    if (!open) return;
    const today = todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone);
    let last: string | null = null;
    try {
      last = localStorage.getItem(OPENED_KEY);
      localStorage.setItem(OPENED_KEY, today);
    } catch {}
    if (!last || !openedAfterGap(last, today)) return;
    let live = true;
    void getSinceLastTime(last).then(
      (counts) => live && setStarter(sinceStarter(counts)),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [open]);

  function takeStarter(text: string) {
    setStarter(null);
    buddyChat.setDraft(text);
    input.current?.focus();
  }
  const starterText = starter && ai !== false ? t(`since.${starter.key}`, { finished: starter.finished, cameBack: starter.cameBack }) : null;

  // Jump to the end when the chat opens.
  useEffect(() => {
    if (!open) return;
    stick.current = true;
    const frame = requestAnimationFrame(() => list.current?.scrollTo({ top: list.current.scrollHeight }));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  // Follow new messages and streamed text, unless the user scrolled up to read.
  useEffect(() => {
    const el = list.current;
    if (!open || !el || !stick.current) return;
    const smooth = !live && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, [open, messages.length, pending, live, live?.text.length, typing]);

  function startPull(e: React.PointerEvent) {
    if (desktop || (e.target as HTMLElement).closest("button")) return;
    drag.current = { y: e.clientY, at: performance.now() };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function movePull(e: React.PointerEvent) {
    if (drag.current) setPull(Math.max(0, e.clientY - drag.current.y));
  }

  function endPull(e: React.PointerEvent) {
    const start = drag.current;
    drag.current = null;
    setDragging(false);
    if (!start) return;
    const distance = Math.max(0, e.clientY - start.y);
    const speed = distance / Math.max(1, performance.now() - start.at);
    if (distance > SWIPE_CLOSE || (distance > 24 && speed > 0.6)) {
      input.current?.blur();
      buddyChat.close();
      // Let the closing animation start from where the finger let go.
      setTimeout(() => setPull(0), 250);
    } else setPull(0);
  }

  function clear() {
    const previous = buddyChat.get().messages;
    buddyChat.clear();
    toast(t("cleared"), { action: { label: t("undo"), onClick: () => buddyChat.restore(previous) } });
    input.current?.focus();
  }

  /** Sends the question again that a failed reply belongs to. */
  function retry(failedId: string) {
    const list = buddyChat.get().messages;
    const at = list.findIndex((m) => m.id === failedId);
    const question = list[at - 1];
    if (at < 1 || question?.role !== "user") return;
    buddyChat.remove([question.id, failedId]);
    void submit(question.text);
  }

  /** A /command opens its widget on the spot (no AI); anything else goes to Pebble. */
  async function submit(raw: string) {
    const text = raw.trim();
    if (!text || buddyChat.get().pending) return;
    if (!isSlash(text)) {
      if (ai === false) return aiError("no_key");
      return send(text);
    }
    const spec = parseSlash(text);
    buddyChat.setDraft("");
    if (!spec) {
      toast(t("slash.unknown", { list: SLASH_COMMANDS.map((c) => `/${c.name}`).join(" ") }));
      return;
    }
    stick.current = true;
    await showWidgetInChat(text, spec, t("widgetFailed"));
  }

  /** A chip: the same as typing its command. */
  function openChip(label: string, spec: WidgetSpec) {
    if (buddyChat.get().pending) return;
    stick.current = true;
    void showWidgetInChat(label, spec, t("widgetFailed"));
  }

  const matches = matchCommands(draft);
  const slashOpen = matches.length > 0 && !slashClosed;
  const slashAt = Math.min(slashPick, Math.max(0, matches.length - 1));

  async function send(raw: string) {
    const text = raw.trim().slice(0, MESSAGE_CHARS);
    if (!text || buddyChat.get().pending) return;
    const history = historyOf(buddyChat.get().messages);
    const withMood = shareMood;
    setShareMood(false);
    stick.current = true;
    buddyChat.add({ id: newMessageId(), role: "user", text });
    buddyChat.setDraft("");
    buddyChat.setPending(true);
    const controller = new AbortController();
    stopper.current = controller;
    let written = "";
    setLive({ text: "", tool: null });
    const result = await buddy.think(
      streamBuddyMessage(history, text, withMood, {
        signal: controller.signal,
        onText: (delta) => {
          written += delta;
          setLive({ text: written, tool: null });
        },
        onTool: (tool) => setLive({ text: written, tool }),
      }),
    );
    stopper.current = null;
    setLive(null);
    buddyChat.setPending(false);
    if (!result.ok && result.error === "stopped") {
      // Keep what was already written; nothing else happens.
      if (written.trim()) buddyChat.add({ id: newMessageId(), role: "assistant", text: liveText(written).trim(), stopped: true });
      return;
    }
    if (result.ok) {
      const { text: reply, refs, changes, widgets, usage, today } = result.data;
      buddyChat.add({
        id: newMessageId(),
        role: "assistant",
        text: reply,
        refs,
        usage,
        today,
        ...(widgets.length > 0 && { widgets }),
        ...(changes.length > 0 && { changes, changeState: "open" as const }),
      });
    } else {
      buddyChat.add({ id: newMessageId(), role: "assistant", text: tAi(`errors.${result.error}`), failed: true });
      if (result.error === "no_key" || result.error === "invalid_key" || result.error === "model_unavailable") aiError(result.error);
    }
  }

  return (
    <Sheet open={hydrated && open} onOpenChange={(next) => (next ? buddyChat.open() : buddyChat.close())} modal={!desktop}>
      <SheetContent
        side={desktop ? "right" : "bottom"}
        data-buddy-chat=""
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          if (desktop) input.current?.focus();
        }}
        onCloseAutoFocus={(e) => e.preventDefault()}
        // Esc skips an open suggestion first; the next Esc closes the chat.
        onEscapeKeyDown={(e) => {
          if (slashOpen) {
            e.preventDefault();
            setSlashClosed(true);
            return;
          }
          if (!openCard || pending) return;
          e.preventDefault();
          cards.skip(openCard);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.nativeEvent.isComposing || !openCard || pending) return;
          e.preventDefault();
          void cards.apply(openCard);
        }}
        // On desktop the page stays usable next to the chat; close it with Esc or the button.
        onInteractOutside={(e) => desktop && e.preventDefault()}
        style={
          desktop
            ? undefined
            : {
                // Above the on-screen keyboard, filling what's left of the screen while typing.
                ...(typing && keys && { bottom: keys.keyboard, height: keys.visible - 8 }),
                translate: pull ? `0 ${pull}px` : undefined,
                transition: dragging ? "none" : undefined,
              }
        }
        className={cn(
          "gap-0",
          desktop
            ? "data-[side=right]:w-full data-[side=right]:sm:max-w-md"
            : cn(
                "overflow-hidden rounded-t-2xl data-[side=bottom]:h-[90dvh] [&>[data-slot=sheet-close]]:top-4 [&>[data-slot=sheet-close]]:size-9",
                !typing && "pb-[env(safe-area-inset-bottom)]",
              ),
        )}
      >
        <SheetHeader
          className={cn(
            "relative flex-row items-center gap-2 border-b px-4 py-3 pr-12",
            !desktop && "touch-none pt-5 select-none",
          )}
          onPointerDown={startPull}
          onPointerMove={movePull}
          onPointerUp={endPull}
          onPointerCancel={endPull}
        >
          {!desktop && <span aria-hidden className="absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-muted-foreground/30" />}
          <SheetTitle className="flex-1 text-base">{t("title")}</SheetTitle>
          <SheetDescription className="sr-only">{t("description")}</SheetDescription>
          {messages.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-muted-foreground pointer-coarse:h-9"
              onClick={clear}
              disabled={pending}
            >
              <RotateCcw />
              {t("clear")}
            </Button>
          )}
        </SheetHeader>

        <div
          ref={list}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK;
          }}
          className="flex flex-1 flex-col overflow-y-auto overscroll-contain px-4 py-4"
          aria-live="polite"
        >
          {messages.length === 0 ? (
            // On phones the starters sit at the bottom, near the thumb and the field.
            <div className={cn("space-y-4", !desktop && "mt-auto")}>
              <p className="text-sm leading-relaxed text-muted-foreground">{ai === false ? t("noKey") : t("greeting")}</p>
              {ai === false && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    buddyChat.close();
                    router.push("/settings#ai");
                  }}
                >
                  {tAi("openSettings")}
                </Button>
              )}
              <div className="flex flex-wrap gap-2">
                {WIDGET_CHIPS.map(({ key, spec }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => openChip(t(`widgetChips.${key}`), spec)}
                    className="lift rounded-full border border-dashed bg-background px-3 py-1.5 text-sm hover:bg-accent pointer-coarse:py-2"
                  >
                    {t(`widgetChips.${key}`)}
                  </button>
                ))}
              </div>
              {ai !== false && (
                <div className="flex flex-wrap gap-2">
                  {starterText && (
                    <button
                      type="button"
                      onClick={() => takeStarter(starterText)}
                      className="lift rounded-full border border-primary/30 bg-accent/60 px-3 py-1.5 text-left text-sm hover:bg-accent pointer-coarse:py-2"
                    >
                      {starterText}
                    </button>
                  )}
                  {suggestionsFor(new Date().getHours()).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => send(t(`suggestions.${s}`))}
                      className="lift rounded-full border bg-background px-3 py-1.5 text-sm hover:bg-accent pointer-coarse:py-2"
                    >
                      {t(`suggestions.${s}`)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <ul className="space-y-4">
              {messages.map((m) => (
                <li key={m.id}>
                  <Message
                    message={m}
                    latest={m === openCard}
                    onNavigate={() => !desktop && buddyChat.close()}
                    onRetry={m.failed && m === messages.at(-1) && !pending ? () => retry(m.id) : undefined}
                  />
                </li>
              ))}
              {live?.text.trim() && (
                <li>
                  <RichText text={liveText(live.text)} refs={{}} live onNavigate={() => {}} className="mr-6" />
                </li>
              )}
              {pending && (!live?.text.trim() || live.tool) && (
                <li className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                  <span className="flex gap-1" aria-hidden>
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60 motion-reduce:animate-none"
                        style={{ animationDelay: `${i * 120}ms` }}
                      />
                    ))}
                  </span>
                  {live?.tool && TOOL_STATUS.has(live.tool) ? t(`using.${live.tool}` as "using.tasks") : t("thinking")}
                </li>
              )}
            </ul>
          )}
        </div>

        {starterText && messages.length > 0 && !pending && (
          <div className="flex items-center gap-1 border-t px-3 pt-2">
            <button
              type="button"
              onClick={() => takeStarter(starterText)}
              className="lift min-w-0 flex-1 truncate rounded-full border border-primary/30 bg-accent/60 px-3 py-1.5 text-left text-sm hover:bg-accent pointer-coarse:py-2"
              title={starterText}
            >
              {starterText}
            </button>
            <Button variant="ghost" size="icon" className="size-8 shrink-0 text-muted-foreground pointer-coarse:size-10" onClick={() => setStarter(null)} aria-label={t("since.dismiss")}>
              <X className="size-4" />
            </Button>
          </div>
        )}
        {slashOpen && (
          <ul role="listbox" aria-label={t("slash.label")} className="max-h-44 overflow-y-auto border-t px-2 py-1.5">
            {matches.map((c, i) => (
              <li key={c.name} role="option" aria-selected={i === slashAt}>
                <button
                  type="button"
                  // Keep focus in the field.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void submit(`/${c.name}`)}
                  className={cn(
                    "flex w-full items-baseline gap-2 rounded-lg px-2 py-1.5 text-left text-sm pointer-coarse:py-2.5",
                    i === slashAt ? "bg-accent" : "hover:bg-accent/60",
                  )}
                >
                  <span className="font-medium">
                    /{c.name}
                    {c.arg && <span className="font-normal text-muted-foreground"> {c.arg}</span>}
                  </span>
                  <span className="min-w-0 truncate text-xs text-muted-foreground">{t(`slash.${c.name}` as "slash.today")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className={cn("flex items-end gap-1.5 p-3", !(starterText && messages.length > 0 && !pending) && "border-t")}
          onSubmit={(e) => {
            e.preventDefault();
            void submit(draft);
          }}
        >
          <textarea
            ref={input}
            value={draft}
            onChange={(e) => {
              buddyChat.setDraft(e.target.value);
              setSlashPick(0);
              setSlashClosed(false);
            }}
            onKeyDown={(e) => {
              if (slashOpen && !e.nativeEvent.isComposing) {
                const pick = matches[slashAt]!;
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  setSlashPick((slashAt + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
                  return;
                }
                if (e.key === "Tab" && !e.shiftKey) {
                  e.preventDefault();
                  buddyChat.setDraft(`/${pick.name}${pick.arg ? " " : ""}`);
                  return;
                }
                if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
                  e.preventDefault();
                  void submit(`/${pick.name}`);
                  return;
                }
              }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                // Ctrl+Enter with a suggestion open applies it (handled by the sheet).
                if ((e.ctrlKey || e.metaKey) && openCard) return;
                e.preventDefault();
                void submit(draft);
              }
            }}
            rows={1}
            enterKeyHint="send"
            maxLength={MESSAGE_CHARS}
            placeholder={ai === false ? t("placeholderNoKey") : t("placeholder")}
            aria-label={t("placeholder")}
            className="field-sizing-content max-h-32 min-h-9 flex-1 pointer-coarse:min-h-11 pointer-coarse:py-2.5 resize-none rounded-xl border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          {ai !== false && (
            <Button
              type="button"
              size="icon"
              variant={shareMood ? "secondary" : "ghost"}
              className={cn("size-9 shrink-0 pointer-coarse:size-11", shareMood ? "text-primary" : "text-muted-foreground")}
              aria-pressed={shareMood}
              aria-label={t("shareMood.label")}
              title={shareMood ? t("shareMood.on") : t("shareMood.off")}
              onClick={() => setShareMood(!shareMood)}
            >
              <Heart className={cn(shareMood && "fill-current")} />
            </Button>
          )}
          {ai !== false && (
            <MicButton
              showLanguage={false}
              onFinal={(spoken) => {
                const current = buddyChat.get().draft.trim();
                buddyChat.setDraft(current ? `${current} ${spoken}` : spoken);
                input.current?.focus();
              }}
            />
          )}
          {pending ? (
            <Button
              type="button"
              size="icon"
              variant="secondary"
              className="size-9 rounded-xl pointer-coarse:size-11"
              onClick={() => stopper.current?.abort()}>
              <Square className="size-3.5 fill-current" />
              <span className="sr-only">{t("stop")}</span>
            </Button>
          ) : (
            <Button type="submit" size="icon" className="size-9 rounded-xl pointer-coarse:size-11" disabled={!draft.trim()}>
              <ArrowUp />
              <span className="sr-only">{t("send")}</span>
            </Button>
          )}
        </form>
        {!typing && <ChatCost messages={messages} compact={!desktop} />}
      </SheetContent>
    </Sheet>
  );
}

/**
 * What this conversation has cost on the user's key, estimated from list prices, plus what a
 * hundred more messages like these would cost. Hidden until there's a reply to price.
 */
function ChatCost({ messages, compact: small }: { messages: ChatMessage[]; compact: boolean }) {
  const t = useTranslations("buddy.chat.cost");
  // Phones show only the total; a tap shows the rest (there's no hover for the details).
  const [more, setMore] = useState(false);
  const priced = messages.flatMap((m) => (m.usage ? [m.usage] : []));
  if (priced.length === 0) return null;
  const tokens = priced.reduce((n, u) => n + u.input + u.output + u.cacheRead + u.cacheWrite, 0);
  const costs = priced.map((u) => ({ model: u.model ? modelLabel(u.model) : "?", cost: costOf(u, u.model, u.line), as: pricedAs(u.model, u.line) }));
  const standIns = [...new Set(costs.filter((c) => c.as?.standIn).map((c) => `${c.model} → ${modelLabel(c.as!.id)}`))];
  const known = costs.filter((c) => c.cost !== null);
  const unknownModels = [...new Set(costs.filter((c) => c.cost === null).map((c) => c.model))];
  const total = known.reduce((n, c) => n + c.cost!, 0);
  const avg = known.length ? total / known.length : 0;
  const models = [...new Set(costs.map((c) => c.model))].join(", ");
  const hint = [t("hint", { asOf: PRICES_AS_OF, models }), ...standIns.map((pair) => t("standIn", { pair }))];
  if (small && !more) {
    return (
      <button
        type="button"
        onClick={() => setMore(true)}
        aria-expanded={false}
        title={t("more")}
        className="flex w-full items-center gap-2 border-t bg-muted/30 px-4 py-2 text-left text-[11px] text-muted-foreground tabular-nums"
      >
        <span className="font-medium text-foreground/80">
          {known.length > 0 ? t("total", { cost: formatCost(total) }) : t("replies", { count: priced.length, tokens: compact.format(tokens) })}
        </span>
        <ChevronUp className="ml-auto size-3.5" />
      </button>
    );
  }
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t bg-muted/30 px-4 py-1.5 text-[11px] text-muted-foreground tabular-nums",
        small && "py-2",
      )}
      title={small ? undefined : hint.join("\n")}
    >
      {small && (
        <button type="button" onClick={() => setMore(false)} aria-expanded className="order-last -my-1 ml-auto p-1" aria-label={t("less")}>
          <ChevronDown className="size-3.5" />
        </button>
      )}
      {known.length > 0 && (
        <span className="font-medium text-foreground/80">
          {t("total", { cost: formatCost(total) })}
          {standIns.length > 0 && <span className="font-normal text-muted-foreground">{t("estimated")}</span>}
        </span>
      )}
      <span>{t("replies", { count: priced.length, tokens: compact.format(tokens) })}</span>
      {unknownModels.length > 0 && <span>{t("unknown", { models: unknownModels.join(", ") })}</span>}
      {known.length > 0 && (
        <span className={cn(!small && "ml-auto")}>{t("projection", { avg: formatCost(avg), hundred: formatCost(avg * 100) })}</span>
      )}
      {small && hint.map((line) => <p key={line} className="basis-full pt-1 leading-snug text-muted-foreground/80">{line}</p>)}
    </div>
  );
}

function Message({
  message,
  latest,
  onNavigate,
  onRetry,
}: {
  message: ChatMessage;
  /** The open card the chat's keys act on. */
  latest: boolean;
  onNavigate: () => void;
  onRetry?: () => void;
}) {
  const t = useTranslations("buddy.chat");
  if (message.role === "user") {
    return (
      <div className="flex justify-end pl-10">
        <div className="rounded-2xl rounded-br-md bg-primary/10 px-3 py-2 text-sm break-words whitespace-pre-wrap">{message.text}</div>
      </div>
    );
  }
  if (message.failed) {
    return (
      <div className="mr-6 flex items-start gap-2 rounded-xl bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
        <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive/80" />
        <p className="flex-1">{message.text}</p>
        {onRetry && (
          <Button size="sm" variant="ghost" className="-my-1 h-7 text-foreground pointer-coarse:h-9" onClick={onRetry}>
            <RotateCcw />
            {t("retry")}
          </Button>
        )}
      </div>
    );
  }
  const u = message.usage;
  const total = u ? u.input + u.output + u.cacheRead + u.cacheWrite : 0;
  return (
    <div className="mr-6 space-y-2">
      <RichText text={message.text} refs={message.refs ?? {}} onNavigate={onNavigate} />
      {message.stopped && <p className="text-[11px] text-muted-foreground/70">{t("stopped")}</p>}
      {message.widgets?.map((w, i) => <ChatWidget key={i} widget={w} onNavigate={onNavigate} />)}
      {message.changes && message.changes.length > 0 && <ChangeCard message={message} latest={latest} />}
      {u && (
        <p
          className="text-[11px] text-muted-foreground/70 tabular-nums"
          title={t("tokensDetail", { calls: u.calls, input: u.input, output: u.output, cached: u.cacheRead })}
        >
          {(() => {
            const cost = costOf(u, u.model, u.line);
            return cost === null
              ? t("tokens", { count: total, short: compact.format(total) })
              : t("replyCost", { tokens: compact.format(total), cost: formatCost(cost) });
          })()}
        </p>
      )}
    </div>
  );
}

// ── Text with links ──────────────────────────────────────────────────────────

const TOKEN = /(\[\[[0-9a-f]{8}\]\]|\*\*[^*\n]+\*\*)/g;
const LIST = /^\s*(?:[-•*]|\d+[.)])\s+/;

/** Claude's plain text: short paragraphs, simple lists, **bold**, and `[[id]]` as links. */
function RichText({
  text,
  refs,
  onNavigate,
  className,
  live,
}: {
  text: string;
  refs: Record<string, ChatRef>;
  onNavigate: () => void;
  className?: string;
  /** Still streaming: mentions show as placeholders until the reply resolves them. */
  live?: boolean;
}) {
  const inline = (line: string) =>
    line.split(TOKEN).map((part, i) => {
      if (part.startsWith("[[") && part.endsWith("]]")) {
        const ref = refs[part.slice(2, -2)];
        if (ref) return <RefChip key={i} target={ref} onNavigate={onNavigate} />;
        return live ? (
          <span key={i} className="inline-block h-4 w-16 animate-pulse rounded-md bg-accent align-middle motion-reduce:animate-none" />
        ) : null;
      }
      if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
      return <Fragment key={i}>{part}</Fragment>;
    });

  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) {
      blocks.push({ list: false, lines: [] });
      continue;
    }
    const list = LIST.test(line);
    const last = blocks.at(-1);
    if (last && last.list === list && last.lines.length > 0) last.lines.push(list ? line.replace(LIST, "") : line);
    else blocks.push({ list, lines: [list ? line.replace(LIST, "") : line] });
  }

  return (
    <div className={cn("space-y-2 text-sm leading-relaxed", className)}>
      {blocks
        .filter((b) => b.lines.length > 0)
        .map((b, i) =>
          b.list ? (
            <ul key={i} className="list-disc space-y-1 pl-5 marker:text-muted-foreground/60">
              {b.lines.map((l, j) => (
                <li key={j}>{inline(l)}</li>
              ))}
            </ul>
          ) : (
            <p key={i}>
              {b.lines.map((l, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  {inline(l)}
                </Fragment>
              ))}
            </p>
          ),
        )}
    </div>
  );
}

const REF_ICON: Record<ChatRef["kind"], LucideIcon> = {
  task: CircleDot,
  project: FolderOpen,
  person: User,
  meeting: NotebookPen,
};

function RefChip({ target, onNavigate }: { target: ChatRef; onNavigate: () => void }) {
  const router = useRouter();
  const Icon = REF_ICON[target.kind];
  const open = () => {
    onNavigate();
    if (target.kind === "task") return taskDetail.open(target.id);
    router.push(`/${target.kind === "person" ? "people" : `${target.kind}s`}/${target.id}`);
  };
  return (
    <button
      type="button"
      onClick={open}
      className="mx-0.5 inline-flex max-w-full items-baseline gap-1 rounded-md bg-accent px-1.5 py-px text-left align-baseline font-medium text-foreground hover:bg-accent/70 active:bg-accent/60 pointer-coarse:py-0.5"
    >
      <Icon className="size-3 shrink-0 translate-y-px self-center text-muted-foreground" />
      <span className="truncate">{target.title}</span>
    </button>
  );
}

// ── Suggested changes ────────────────────────────────────────────────────────

/** Cards being applied right now (a click and Ctrl+Enter never apply the same card twice). */
const applying = new Set<string>();

/**
 * Apply, undo and skip for suggestion cards, shared by the card's buttons and the chat's keys
 * (`Ctrl+Enter` applies the newest open card, `Esc` skips it): same path, same undo toast.
 */
function useChangeActions() {
  const t = useTranslations("buddy.chat");

  async function undo(id: string) {
    const run = undos.get(id);
    if (!run) return;
    undos.delete(id);
    await run();
    buddyChat.update(id, { changeState: "undone" });
  }

  async function apply(message: ChatMessage, onBusy?: (busy: boolean) => void) {
    const skipped = new Set(message.skipped ?? []);
    const chosen = (message.changes ?? []).filter((_, i) => !skipped.has(i));
    if (chosen.length === 0 || applying.has(message.id) || (message.changeState ?? "open") !== "open") return;
    applying.add(message.id);
    onBusy?.(true);
    const result = await applyChanges(chosen, message.today ?? null).finally(() => applying.delete(message.id));
    onBusy?.(false);
    if (result.applied > 0) {
      undos.set(message.id, result.undo);
      buddyChat.update(message.id, { changeState: "applied" });
      if (chosen.some((c) => c.kind === "status" && c.status === "done")) buddy.celebrate();
      toast.success(t("appliedToast", { count: result.applied }), {
        action: { label: t("undo"), onClick: () => void undo(message.id) },
      });
    }
    if (result.failed > 0) toast.error(t("failedToast", { count: result.failed }));
  }

  function skip(message: ChatMessage) {
    if (applying.has(message.id)) return;
    buddyChat.update(message.id, { changeState: "dismissed" });
  }

  return { apply, undo, skip };
}

function ChangeCard({ message, latest }: { message: ChatMessage; latest: boolean }) {
  const t = useTranslations("buddy.chat");
  const [busy, setBusy] = useState(false);
  const { apply, undo, skip } = useChangeActions();
  const changes = message.changes!;
  const state = message.changeState ?? "open";
  const skipped = new Set(message.skipped ?? []);
  const chosen = changes.filter((_, i) => !skipped.has(i));
  const choosable = state === "open" && changes.length > 1;
  const toggle = (i: number) =>
    buddyChat.update(message.id, { skipped: skipped.has(i) ? [...skipped].filter((n) => n !== i) : [...skipped, i] });

  return (
    <div className={cn("rounded-xl border bg-background p-2", state !== "open" && "opacity-80")}>
      <ul className="space-y-0.5">
        {changes.map((c, i) => (
          <ChangeRow
            key={i}
            change={c}
            today={message.today}
            off={skipped.has(i)}
            onToggle={choosable && !busy ? () => toggle(i) : undefined}
          />
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-2 px-1">
        {state === "open" ? (
          <>
            <Button size="sm" className="h-7 pointer-coarse:h-9" onClick={() => void apply(message, setBusy)} disabled={busy || chosen.length === 0}>
              <Check />
              {changes.length === 1
                ? t("apply")
                : chosen.length === changes.length
                  ? t("applyAll", { count: changes.length })
                  : t("applySome", { count: chosen.length })}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-muted-foreground pointer-coarse:h-9"
              disabled={busy}
              onClick={() => skip(message)}
            >
              {t("skip")}
            </Button>
            {choosable ? (
              <span className="ml-auto text-[11px] text-muted-foreground/70 max-sm:order-first max-sm:ml-0 max-sm:basis-full">
                {t("tapToSkip")}
              </span>
            ) : (
              latest && <span className="ml-auto hidden text-[11px] text-muted-foreground/70 [@media(pointer:fine)]:inline">{t("cardKeys")}</span>
            )}
          </>
        ) : (
          <>
            <span className="text-xs text-muted-foreground">{t(`state.${state}`)}</span>
            {state === "applied" && undos.has(message.id) && (
              <Button size="sm" variant="ghost" className="h-7 text-muted-foreground pointer-coarse:h-9" onClick={() => void undo(message.id)}>
                {t("undo")}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const CHANGE_ICON: Record<string, LucideIcon> = {
  create: Plus,
  done: CircleCheck,
  open: RotateCcw,
  move: CalendarClock,
  focus: Star,
  unfocus: StarOff,
  edit: SquarePen,
  phaseAdd: GanttChart,
  phaseMove: MoveHorizontal,
  milestoneAdd: Flag,
  taskPhase: Layers,
  taskPhaseNone: Layers,
  decisionAdd: Gavel,
};

function ChangeRow({
  change,
  today,
  off,
  onToggle,
}: {
  change: ChatChange;
  today?: string;
  /** Left out by the user: not applied. */
  off: boolean;
  /** Set while the user can still pick which changes to apply. */
  onToggle?: () => void;
}) {
  const t = useTranslations("buddy.chat.change");
  const tt = useTranslations("tasks");
  const day = (d: string) =>
    today ? formatDay(d, today, { today: tt("day.today"), tomorrow: tt("day.tomorrow"), yesterday: tt("day.yesterday") }) : d;
  const place = (p: Placement) => {
    switch (p.kind) {
      case "inbox":
        return tt("place.inbox");
      case "today":
        return tt("day.today");
      case "tomorrow":
        return tt("day.tomorrow");
      case "date":
        return day(p.date);
      case "thisWeek":
        return tt("meta.thisWeek");
      case "nextWeek":
        return tt("meta.nextWeek");
      case "week":
        return tt("meta.week", { day: day(p.weekStart) });
      case "anytime":
        return t("anytime");
      case "someday":
        return tt("place.someday");
    }
  };

  let key: string;
  let title: string;
  let extra: Record<string, string> = {};
  const details: string[] = [];
  switch (change.kind) {
    case "create": {
      key = "create";
      title = change.input.title;
      details.push(place(change.input.placement));
      if (change.input.scheduledTime) details.push(change.input.scheduledTime);
      if (change.projectName) details.push(`#${change.projectName}`);
      const names = change.input.people?.map((p) => p.name).filter(Boolean) ?? [];
      if (names.length) details.push(t("people", { names: names.join(", ") }));
      if (change.input.dueDate) details.push(tt("meta.due", { day: day(change.input.dueDate) }));
      if (change.input.estimateMin) details.push(t("estimate", { minutes: change.input.estimateMin }));
      break;
    }
    case "status":
      key = change.status;
      title = change.title;
      break;
    case "move":
      key = "move";
      title = change.title;
      details.push(place(change.placement));
      break;
    case "focus":
      key = change.on ? "focus" : "unfocus";
      title = change.title;
      break;
    case "edit": {
      key = "edit";
      title = change.title;
      const p = change.patch;
      if (p.title) details.push(t("rename", { title: p.title }));
      if (p.dueDate !== undefined) details.push(p.dueDate ? tt("meta.due", { day: day(p.dueDate) }) : t("noDue"));
      if (p.priority !== undefined) details.push(t("priority", { value: p.priority ? tt(`priority.${p.priority as 1 | 2 | 3}`) : tt("priority.none") }));
      if (p.estimateMin) details.push(t("estimate", { minutes: p.estimateMin }));
      if (change.projectName) details.push(`#${change.projectName}`);
      break;
    }
    case "phase_add":
      key = "phaseAdd";
      title = change.name;
      details.push(`${day(change.startDate)}–${day(change.endDate)}`, `#${change.projectName}`);
      break;
    case "phase_move":
      key = "phaseMove";
      title = change.name;
      details.push(`${day(change.startDate)}–${day(change.endDate)}`);
      if (change.pushed > 0) details.push(t("pushes", { count: change.pushed }));
      break;
    case "milestone_add":
      key = "milestoneAdd";
      title = change.name;
      details.push(day(change.date), `#${change.projectName}`);
      if (change.phaseName) details.push(t("inPhase", { phase: change.phaseName }));
      break;
    case "task_phase":
      key = change.phaseName ? "taskPhase" : "taskPhaseNone";
      title = change.title;
      extra = { phase: change.phaseName ?? "" };
      break;
    case "decision_add":
      key = "decisionAdd";
      title = change.text;
      details.push(`#${change.projectName}`);
      if (change.meetingTitle) details.push(t("fromMeeting", { title: change.meetingTitle }));
      break;
  }
  const Icon = CHANGE_ICON[key] ?? Pencil;
  const body = (
    <>
      <Icon className={cn("mt-0.5 size-4 shrink-0", off ? "text-muted-foreground" : "text-primary")} />
      <div className="min-w-0 flex-1">
        <p className={cn("leading-snug", off && "text-muted-foreground line-through decoration-muted-foreground/50")}>
          {t(key as "create", { title, ...extra })}
        </p>
        {details.length > 0 && <p className="text-xs text-muted-foreground">{details.join(" · ")}</p>}
      </div>
    </>
  );
  return (
    <li>
      {onToggle ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={!off}
          onClick={onToggle}
          className="flex w-full items-start gap-2 rounded-lg px-1.5 py-1 text-left text-sm hover:bg-accent/60 active:bg-accent/60 pointer-coarse:py-2"
        >
          {body}
          {off ? (
            <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground/60" />
          ) : (
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" />
          )}
        </button>
      ) : (
        <div className={cn("flex items-start gap-2 px-1.5 py-1 text-sm", off && "opacity-70")}>{body}</div>
      )}
    </li>
  );
}
