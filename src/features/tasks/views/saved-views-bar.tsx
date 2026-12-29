"use client";

import { Bookmark, BookmarkPlus, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useItemMenu } from "@/components/item-menu/use-item-menu";
import { useLinkItems } from "@/components/item-menu/use-link-items";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  addView,
  cleanViewName,
  MAX_SAVED_VIEWS,
  removeView,
  renameView,
  restoreView,
  savedViewHref,
  VIEW_NAME_MAX,
  viewForQuery,
  type SavedView,
} from "@/lib/tasks/saved-views";
import { cn } from "@/lib/utils";
import { savedViews, useSavedViews } from "../lib/saved-views-store";
import { saveSavedViews } from "../saved-views-actions";

/**
 * Saved views on All tasks: one chip per view (opens it), "Save view" for the current filters,
 * rename and delete from each chip's menu. Every change is optimistic with an undo toast.
 */
export function SavedViewsBar({ initial, query }: { initial: SavedView[]; query: string }) {
  const t = useTranslations("tasks.views");
  const { views: stored, saveRequest } = useSavedViews();
  const views = stored ?? initial;
  const active = viewForQuery(views, query);
  const canSave = query !== "" && !active && views.length < MAX_SAVED_VIEWS;

  // Fresh server data (after a save or on navigation) replaces the page's copy.
  useEffect(() => {
    savedViews.set(initial);
  }, [initial]);

  // The palette's "Save these filters as a view" (only listed while there's something to save).
  const [saveOpen, setSaveOpen] = useState(false);
  const seenRequest = useRef(saveRequest);
  useEffect(() => {
    if (saveRequest === seenRequest.current) return;
    seenRequest.current = saveRequest;
    if (!canSave) return;
    // After the palette has closed and handed focus back, or the field would lose it at once.
    const timer = setTimeout(() => setSaveOpen(true), 80);
    return () => clearTimeout(timer);
  }, [saveRequest, canSave]);
  // Tell the palette what could be saved here.
  useEffect(() => {
    savedViews.setCurrent(canSave ? query : null);
    return () => savedViews.setCurrent(null);
  }, [canSave, query]);

  const [renaming, setRenaming] = useState<string | null>(null);

  /** Stores `next` (optimistic); on success offers `undo`, computed from the list as it is then. */
  async function commit(next: SavedView[], message?: string, undo?: (current: SavedView[]) => SavedView[]) {
    const prev = savedViews.get() ?? views;
    savedViews.set(next);
    const res = await saveSavedViews(next).catch(() => ({ ok: false as const, error: "unknown" as const }));
    if (!res.ok) {
      savedViews.set(prev);
      toast.error(t("error"));
      return;
    }
    savedViews.set(res.data);
    if (message && undo) {
      toast(message, {
        action: { label: t("undo"), onClick: () => void commit(undo(savedViews.get() ?? [])) },
      });
    }
  }

  function save(name: string) {
    const clean = cleanViewName(name);
    if (!clean) return;
    setSaveOpen(false);
    const view = { id: crypto.randomUUID(), name: clean, query };
    void commit(addView(views, view), t("saved", { name: clean }), (current) => removeView(current, view.id));
  }

  function rename(view: SavedView, name: string) {
    setRenaming(null);
    const clean = cleanViewName(name);
    if (!clean || clean === view.name) return;
    void commit(renameView(views, view.id, clean), t("renamed"), (current) => renameView(current, view.id, view.name));
  }

  function remove(view: SavedView) {
    const index = views.findIndex((v) => v.id === view.id);
    void commit(removeView(views, view.id), t("deleted", { name: view.name }), (current) =>
      restoreView(current, view, index),
    );
  }

  if (views.length === 0 && !canSave) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("label")}>
      {views.map((view) =>
        renaming === view.id ? (
          <NameInput
            key={view.id}
            initial={view.name}
            label={t("renameLabel", { name: view.name })}
            saveOnBlur
            onDone={(name) => (name === null ? setRenaming(null) : rename(view, name))}
          />
        ) : (
          <ViewChip
            key={view.id}
            view={view}
            active={active?.id === view.id}
            onRename={() => setRenaming(view.id)}
            onDelete={() => remove(view)}
          />
        ),
      )}
      {canSave && (
        <Popover open={saveOpen} onOpenChange={setSaveOpen}>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 text-muted-foreground">
              <BookmarkPlus /> {t("save")}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 p-2">
            <NameInput
              initial=""
              label={t("nameLabel")}
              placeholder={t("namePlaceholder")}
              onDone={(name) => (name === null ? setSaveOpen(false) : save(name))}
              className="w-full"
            />
            <p className="px-1 pt-1.5 text-xs text-muted-foreground">{t("saveHint")}</p>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

/** One saved view: opens it; "⋯", right-click or a hold for its actions. */
function ViewChip({ view, active, onRename, onDelete }: { view: SavedView; active: boolean; onRename: () => void; onDelete: () => void }) {
  const t = useTranslations("tasks.views");
  const link = useLinkItems();
  const menu = useItemMenu(() => ({
    title: view.name,
    groups: [
      link(savedViewHref(view), { scroll: false }),
      [
        { id: "rename", label: t("rename"), icon: Pencil, onSelect: onRename },
        { id: "delete", label: t("delete"), icon: Trash2, destructive: true, onSelect: onDelete },
      ],
    ],
  }));
  return (
    <span
      {...menu.props}
      className={cn(
        "group/view inline-flex h-8 items-center rounded-lg border text-sm transition-colors",
        active
          ? "border-transparent bg-accent text-accent-foreground"
          : "border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Link
        href={savedViewHref(view)}
        scroll={false}
        aria-current={active ? "page" : undefined}
        className="flex h-full max-w-56 items-center gap-1.5 rounded-l-lg pl-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <Bookmark className="size-3.5 shrink-0" />
        <span className="truncate">{view.name}</span>
      </Link>
      <button
        type="button"
        aria-label={t("menu", { name: view.name })}
        {...menu.trigger}
        className="grid h-full w-7 place-items-center rounded-r-lg opacity-60 outline-none hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/40 pointer-coarse:w-9"
      >
        <MoreHorizontal className="size-3.5" />
      </button>
    </span>
  );
}

/** One-line name field: Enter saves, Esc cancels with `null`. */
function NameInput({
  initial,
  label,
  placeholder,
  onDone,
  saveOnBlur = false,
  className,
}: {
  initial: string;
  label: string;
  placeholder?: string;
  /** Rename keeps a changed name on blur; a new view's name is only saved with Enter. */
  saveOnBlur?: boolean;
  onDone: (name: string | null) => void;
  className?: string;
}) {
  const [value, setValue] = useState(initial);
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  return (
    <input
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => finish(saveOnBlur && value.trim() && value !== initial ? value : null)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          finish(value.trim() ? value : null);
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish(null);
        }
      }}
      aria-label={label}
      placeholder={placeholder}
      maxLength={VIEW_NAME_MAX}
      className={cn(
        "h-8 min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40",
        className,
      )}
    />
  );
}
