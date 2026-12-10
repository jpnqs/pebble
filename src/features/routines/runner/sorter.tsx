"use client";

import { ArrowRight, Check } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { TaskMeta, type TaskView } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { currentItem } from "../lib/pool";
import { useRunner, useStepKeys, useStepValue } from "./context";
import { Counter, FocusCard, OptionButton } from "./ui";

export type SortOption = {
  /** Keyboard key (matched case-insensitively), also shown as the hint. */
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  run: (task: TaskView, helpers: { leave: () => void }) => unknown;
};

/**
 * One item at a time: the item, its choices with key hints, and "leave for now" (→).
 * The item list is live, so a moved/completed/deleted task leaves on its own and the next one slides in.
 */
export function Sorter({
  id,
  items,
  options,
  footer,
  columns = 2,
}: {
  /** Unique per step: remembers which items were left for later (survives pause/resume). */
  id: string;
  items: TaskView[];
  options: SortOption[];
  /** Bulk actions shown under the choices. */
  footer?: React.ReactNode;
  columns?: 2 | 3 | 4;
}) {
  const t = useTranslations("routines.runner");
  const { ctx, next } = useRunner();
  const [left, setLeft] = useStepValue<string[]>(`left:${id}`, []);
  const { current, remaining } = currentItem(items, left);
  const handledAll = items.length === 0;
  const startedWith = useRef(items.length);

  // Everything got a place: move on by itself after a short, satisfying beat.
  useEffect(() => {
    if (!handledAll || startedWith.current === 0) return;
    const timer = setTimeout(next, 900);
    return () => clearTimeout(timer);
  }, [handledAll, next]);

  const leave = () => current && setLeft([...left, current.id]);

  useStepKeys((e, typing) => {
    if (typing || !current) return false;
    if (e.key === "ArrowRight") {
      leave();
      return true;
    }
    const option = options.find((o) => o.key.toLowerCase() === e.key.toLowerCase());
    if (!option || e.shiftKey) return false;
    void option.run(current, { leave });
    return true;
  });

  return (
    <div className="space-y-5">
      <AnimatePresence mode="wait" initial={false}>
        {current ? (
          <FocusCard key={current.id} className="space-y-1 text-center">
            <p className="text-lg font-medium text-balance">{current.title}</p>
            <TaskMeta task={current} ctx={ctx} className="justify-center" />
          </FocusCard>
        ) : (
          <motion.div
            key="empty"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex flex-col items-center gap-3 py-6 text-center"
          >
            <span className="grid size-12 place-items-center rounded-full bg-accent text-primary">
              <Check className="size-6" />
            </span>
            <p className="text-muted-foreground">{handledAll ? t("allSorted") : t("sortedSome")}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {current && (
        <>
          <Counter>{t("toGo", { count: remaining })}</Counter>
          <div
            className={cn(
              "grid grid-cols-2 gap-2",
              columns === 3 && "sm:grid-cols-3",
              columns === 4 && "sm:grid-cols-4",
            )}
          >
            {options.map((o) => (
              <OptionButton key={o.key} keyHint={o.key.toUpperCase()} icon={o.icon} onClick={() => void o.run(current, { leave })}>
                {o.label}
              </OptionButton>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <OptionButton tone="quiet" icon={ArrowRight} keyHint="→" onClick={leave}>
              {t("leave")}
            </OptionButton>
            {footer}
          </div>
        </>
      )}
    </div>
  );
}
