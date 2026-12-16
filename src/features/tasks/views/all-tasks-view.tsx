"use client";

import { FileText, ListTodo, Loader2, Search, SearchX, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/page-header";
import { Shortcut } from "@/components/shortcut";
import { Button } from "@/components/ui/button";
import { useHotkeys } from "@/lib/keyboard/use-hotkeys";
import { todayIn } from "@/lib/dates";
import {
  activeFilterKeys,
  clearAllFilters,
  filtersToQuery,
  serializeFilters,
  stillMatches,
  type TaskFilters,
} from "@/lib/tasks/filters";
import type { SavedView } from "@/lib/tasks/saved-views";
import { cn } from "@/lib/utils";
import type { BrowseResult, TaskFilterOptions } from "@/server/tasks/browse";
import { loadTaskPage } from "../browse-actions";
import { TaskList } from "../components/task-list";
import { useDayLabel } from "../components/task-meta";
import { highlightSegments, notesSnippet, searchWords } from "../lib/highlight";
import type { TaskListCtx, TaskView } from "../lib/model";
import { select } from "../lib/selection";
import { AllTasksFilterBar } from "./all-tasks-filters";
import { SavedViewsBar } from "./saved-views-bar";

const SEARCH_DEBOUNCE_MS = 300;
const LIST_ID = "all-tasks";

type Extra = { query: string; tasks: TaskView[]; hasMore: boolean };

/**
 * All tasks: search field, filter bar (set filters show as removable pills), and the paged list.
 * Filters live in the URL; changing one replaces the URL and the server renders the first page
 * again. Further pages are loaded here (button or scrolling to the end) and kept until the filters
 * change. Offset paging: a row that moves between pages meanwhile is deduped, never shown twice.
 */
export function AllTasksView({
  filters,
  query,
  page,
  options,
  savedViews,
  ctx,
  timeZone,
}: {
  filters: TaskFilters;
  /** `filters` serialised, the key for paging. */
  query: string;
  page: BrowseResult;
  options: TaskFilterOptions;
  savedViews: SavedView[];
  ctx: TaskListCtx;
  timeZone: string;
}) {
  const t = useTranslations("tasks.all");
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  // Show the picked filters at once; the URL (and the server's list) follow.
  const [shown, setShown] = useOptimistic(filters);
  const shownRef = useRef(shown);
  useEffect(() => {
    shownRef.current = shown;
  });

  const apply = useCallback(
    (next: TaskFilters) => {
      startTransition(() => {
        setShown(next);
        router.replace(`${pathname}${filtersToQuery(next)}`, { scroll: false });
      });
    },
    [pathname, router, setShown],
  );

  // ── Search (debounced) ──
  const [text, setText] = useState(filters.q);
  const sentRef = useRef(filters.q);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // The URL changed from elsewhere (back/forward, a chip): follow it unless the user is typing.
    if (filters.q !== sentRef.current && document.activeElement !== inputRef.current) {
      sentRef.current = filters.q;
      setText(filters.q);
    }
  }, [filters.q]);
  const typed = text.trim().replace(/\s+/g, " ");
  // Too short to search (the server needs two characters): keep the list as it is, don't ask.
  const tooShort = typed.length > 0 && searchWords(typed).length === 0;
  const searchQuery = tooShort ? "" : typed;
  const sendSearch = useCallback(
    (q: string) => {
      if (q === sentRef.current) return;
      sentRef.current = q;
      apply({ ...shownRef.current, q });
    },
    [apply],
  );
  useEffect(() => {
    const timer = setTimeout(() => sendSearch(searchQuery), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchQuery, sendSearch]);
  const searching = pending || searchQuery !== filters.q;

  function change(next: TaskFilters) {
    if (next.q !== shownRef.current.q) {
      sentRef.current = next.q;
      setText(next.q);
    }
    apply(next);
  }

  useHotkeys([
    {
      keys: "/",
      handler: () => {
        // Not from inside an open dialog or sheet (e.g. the task detail panel).
        if (document.querySelector('[role="dialog"][data-state="open"]')) return;
        inputRef.current?.focus();
        inputRef.current?.select();
      },
    },
  ]);

  // ── Paging ──
  const [extra, setExtra] = useState<Extra | null>(null);
  const [loading, setLoading] = useState(false);
  const mine = extra?.query === query ? extra : null;
  const hasMore = mine ? mine.hasMore : page.hasMore;
  const tasks = useMemo(() => {
    if (!mine) return page.tasks;
    const seen = new Set(page.tasks.map((x) => x.id));
    return [...page.tasks, ...mine.tasks.filter((x) => !seen.has(x.id))];
  }, [page.tasks, mine]);

  const loadingRef = useRef(false);
  const loadMore = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    try {
      const res = await loadTaskPage(query, tasks.length);
      setExtra((prev) => ({
        query,
        tasks: [...(prev?.query === query ? prev.tasks : []), ...res.tasks],
        hasMore: res.hasMore,
      }));
    } catch {
      toast.error(t("loadError"));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [query, tasks.length, t]);

  // Load the next page when the end of the list scrolls into view.
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || pending) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void loadMore();
    }, { rootMargin: "400px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadMore, pending]);

  const match = useCallback((task: TaskView) => stillMatches(task, filters), [filters]);
  const dayLabel = useDayLabel(ctx.today, { inline: true });
  const renderBadge = useCallback(
    (task: TaskView) => {
      if (task.status === "cancelled") return <StatusBadge>{t("cancelled")}</StatusBadge>;
      if (task.status === "done" && task.completedAt) {
        return <StatusBadge>{t("doneOn", { day: dayLabel(todayIn(timeZone, new Date(task.completedAt))) })}</StatusBadge>;
      }
      return null;
    },
    [t, dayLabel, timeZone],
  );

  // Mark what the list was searched for (the applied query, not what's still being typed).
  const words = useMemo(() => searchWords(filters.q), [filters.q]);
  const renderDetail = useCallback(
    (task: TaskView) => {
      const snippet = notesSnippet(task.title, task.notes, words);
      if (!snippet) return null;
      return (
        <p className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground" title={t("foundInNotes")}>
          <FileText className="size-3 shrink-0" aria-label={t("foundInNotes")} />
          <span className="truncate">
            {highlightSegments(snippet, words).map((s, i) =>
              s.hit ? (
                <mark key={i} className="rounded-sm bg-primary/20 text-inherit">
                  {s.text}
                </mark>
              ) : (
                s.text
              ),
            )}
          </span>
        </p>
      );
    },
    [words, t],
  );

  const activeKeys = activeFilterKeys(filters);
  const filtered = activeKeys.length > 0;
  const onlySearch = activeKeys.length === 1 && activeKeys[0] === "q";

  return (
    <div className="space-y-3">
      <div className="relative">
        {searching ? (
          <Loader2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
        ) : (
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        )}
        <input
          ref={inputRef}
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // ↓ or Enter: on to the results, keyboard-first like every list.
            if (e.key === "ArrowDown" || (e.key === "Enter" && !e.nativeEvent.isComposing)) {
              e.preventDefault();
              sendSearch(searchQuery);
              e.currentTarget.blur();
              if (e.key === "ArrowDown" && tasks[0]) select(LIST_ID, tasks[0].id, 0);
              return;
            }
            if (e.key === "Escape") {
              if (text) setText("");
              else e.currentTarget.blur();
              e.preventDefault();
            }
          }}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchLabel")}
          maxLength={100}
          className="h-10 w-full rounded-xl border border-input bg-transparent pr-9 pl-9 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30 [&::-webkit-search-cancel-button]:hidden"
        />
        {text ? (
          <button
            type="button"
            aria-label={t("clearSearch")}
            onClick={() => {
              setText("");
              inputRef.current?.focus();
            }}
            className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:bg-muted pointer-coarse:right-0.5 pointer-coarse:size-9"
          >
            <X className="size-4" />
          </button>
        ) : (
          <Shortcut keys="/" className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 md:inline-flex" />
        )}
      </div>

      <SavedViewsBar initial={savedViews} query={serializeFilters(shown).toString()} />

      <AllTasksFilterBar filters={shown} options={options} today={ctx.today} onChange={change} />

      <div className="flex h-7 items-center gap-2 text-xs text-muted-foreground">
        {/* An account with no tasks at all gets the empty card below; "No tasks" above it would repeat it. */}
        <span aria-live="polite">
          {tooShort ? t("keepTyping") : filtered || page.total > 0 ? t("count", { count: page.total }) : null}
        </span>
        {activeFilterKeys(shown).length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto h-7 px-2 text-xs text-muted-foreground focus-mode:hidden"
            onClick={() => change(clearAllFilters(shownRef.current))}
          >
            {t("clearAll")}
          </Button>
        )}
      </div>

      <div className={cn("transition-opacity", pending && "opacity-60")}>
        <TaskList
          id={LIST_ID}
          tasks={tasks}
          ctx={ctx}
          match={match}
          sort="none"
          sortable={false}
          aria-label={t("title")}
          renderBadge={renderBadge}
          highlight={words}
          renderDetail={renderDetail}
          emptyState={
            filtered ? (
              <EmptyState icon={SearchX}>
                {onlySearch ? t("emptySearch", { q: filters.q }) : t("emptyFiltered")}
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3 flex mx-auto"
                  onClick={() => change(onlySearch ? { ...shownRef.current, q: "" } : clearAllFilters(shownRef.current))}
                >
                  {onlySearch ? t("clearSearch") : t("clearFilters")}
                </Button>
              </EmptyState>
            ) : (
              <EmptyState icon={ListTodo}>{t("empty")}</EmptyState>
            )
          }
        />
        {hasMore && (
          <div ref={sentinelRef} className="flex justify-center py-4">
            <Button variant="ghost" size="sm" disabled={loading} onClick={() => void loadMore()} className="text-muted-foreground">
              {loading && <Loader2 className="animate-spin" />}
              {loading ? t("loading") : t("loadMore")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function StatusBadge({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] whitespace-nowrap text-muted-foreground">{children}</span>;
}
