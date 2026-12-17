"use client";

import { useSyncExternalStore } from "react";
import type { ChatUsage } from "@/server/ai/claude";
import type { Widget } from "./widgets/types";
import { clipText, HISTORY_TURNS, type ChatChange, type ChatRef } from "./lib";

/**
 * The buddy chat conversation, kept for the browser tab (sessionStorage), and whether the panel is
 * open. Module singleton read with `useSyncExternalStore`, so anything can open the chat.
 */
export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  refs?: Record<string, ChatRef>;
  changes?: ChatChange[];
  /** Frozen snapshots shown under the text; never sent back to Claude. */
  widgets?: Widget[];
  changeState?: "open" | "applied" | "dismissed" | "undone";
  /** The user stopped this reply while it was being written. */
  stopped?: boolean;
  /** Indexes of suggested changes the user left out. */
  skipped?: number[];
  usage?: ChatUsage;
  today?: string;
  /** A reply that failed: shown, but never sent back to Claude. */
  failed?: boolean;
  /** Made by a /command or chip: no AI was asked, so it never goes into the history. */
  local?: boolean;
};

type ChatState = { open: boolean; pending: boolean; messages: ChatMessage[]; draft: string };

const KEY = "pebble:buddy-chat";
let state: ChatState = { open: false, pending: false, messages: [], draft: "" };
let loaded = false;
const listeners = new Set<() => void>();
const SERVER: ChatState = { open: false, pending: false, messages: [], draft: "" };

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    if (Array.isArray(saved)) {
      // Older entries have no widgets; a damaged one is dropped rather than rendered.
      const messages = (saved as ChatMessage[]).filter((m) => m && typeof m.text === "string").map((m) => ({ ...m, widgets: Array.isArray(m.widgets) ? m.widgets : undefined }));
      state = { ...state, messages: messages.slice(-60) };
    }
  } catch {
    // Unreadable: start fresh.
  }
}

function set(patch: Partial<ChatState>) {
  load();
  state = { ...state, ...patch };
  if (patch.messages) {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(state.messages.slice(-60)));
    } catch {
      // Storage full or blocked: the chat still works for this page.
    }
  }
  for (const l of listeners) l();
}

let counter = 0;
export const newMessageId = () => `${Date.now().toString(36)}-${counter++}`;

export const buddyChat = {
  open(draft?: string) {
    set({ open: true, ...(draft !== undefined && { draft }) });
  },
  close: () => set({ open: false }),
  toggle: () => set({ open: !state.open }),
  setDraft: (draft: string) => set({ draft }),
  setPending: (pending: boolean) => set({ pending }),
  add(message: ChatMessage) {
    set({ messages: [...state.messages, message] });
  },
  update(id: string, patch: Partial<ChatMessage>) {
    set({ messages: state.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  },
  remove(ids: string[]) {
    set({ messages: state.messages.filter((m) => !ids.includes(m.id)) });
  },
  clear: () => set({ messages: [], draft: "" }),
  /** Undo for "start over". */
  restore: (messages: ChatMessage[]) => set({ messages }),
  get: () => {
    load();
    return state;
  },
};

export function useBuddyChat() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    buddyChat.get,
    () => SERVER,
  );
}

/**
 * The suggestion card `Ctrl+Enter` applies and `Esc` skips: the newest message with suggested
 * changes, while it's still open (an answered card further up is never reached by keys).
 */
export function latestOpenChanges(messages: readonly ChatMessage[]): ChatMessage | null {
  const last = messages.findLast((m) => (m.changes?.length ?? 0) > 0);
  return last && (last.changeState ?? "open") === "open" ? last : null;
}

const STATE_NOTE = { open: "not applied yet", applied: "applied", dismissed: "skipped", undone: "undone" } as const;

function changeNote(m: ChatMessage) {
  const total = m.changes!.length;
  const left = m.skipped?.length ?? 0;
  const state = STATE_NOTE[m.changeState ?? "open"];
  const which = left > 0 && m.changeState === "applied" ? ` (${total - left} of ${total}; skipped: ${m.skipped!.map((i) => i + 1).join(", ")})` : "";
  return `${total} suggested change${total === 1 ? "" : "s"}: ${state}${which}`;
}

/** Longest earlier turn sent along (the route rejects longer ones; it clips them much shorter anyway). */
const HISTORY_CHARS = 4000;

/**
 * What Claude gets back of earlier turns: plain text only, plus one short note on suggested changes
 * so "undo that" or "yes, do it" make sense. Failed replies are left out. Only the last few turns go
 * (the server keeps no more), so a long conversation never outgrows what the route accepts.
 */
export function historyOf(messages: ChatMessage[]) {
  return messages
    .filter((m) => !m.failed && !m.local)
    .slice(-HISTORY_TURNS)
    .map((m) => ({
      role: m.role,
      text: clipText(m.changes?.length ? `${m.text}\n(${changeNote(m)})` : m.text, HISTORY_CHARS),
    }));
}
