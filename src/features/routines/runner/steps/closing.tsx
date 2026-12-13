"use client";

import { Check, CloudSun, Inbox, ListChecks, Moon, Sparkles, Sunrise, Wind } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { isBuiltinKey, landingFor } from "../../lib/steps";
import { useRunner, useStepKeys, useStepValue } from "../context";
import { KeyCap, StepHeading } from "../ui";

const ICONS = { morning: Sunrise, evening: Moon, weekly: Sparkles, reset: CloudSun, inbox: Inbox, breathe: Wind } as const;
const LANDING_DELAY_MS = 3200;

/** A custom routine's checklist item: one big "done" toggle. Enter checks it and moves on. */
export function CheckStep({ stepId }: { stepId: string }) {
  const t = useTranslations("routines.steps.check");
  const { data } = useRunner();
  const steps = data.custom?.steps ?? [];
  const index = steps.findIndex((s) => s.id === stepId);
  const step = steps[index];
  const [checked, setChecked] = useStepValue<string[]>("checked", []);
  const isChecked = checked.includes(stepId);
  const toggle = () => setChecked(isChecked ? checked.filter((x) => x !== stepId) : [...checked, stepId]);

  // Next checks the item: the engine does that (see commitCurrent in runner.tsx).
  useStepKeys((e, typing) => {
    if (typing || e.key !== " ") return false;
    toggle();
    return true;
  });

  if (!step) return null;
  return (
    <div className="flex flex-col items-center gap-8 pt-4">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {t("progress", { step: index + 1, total: steps.length })}
      </p>
      <StepHeading title={step.title} body={step.note} />
      <button
        type="button"
        role="checkbox"
        aria-checked={isChecked}
        onClick={toggle}
        className="group flex flex-col items-center gap-3 rounded-2xl p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
      >
        <motion.span
          initial={false}
          animate={{ scale: isChecked ? [1, 1.12, 1] : 1 }}
          transition={{ duration: 0.35 }}
          className={
            isChecked
              ? "grid size-20 place-items-center rounded-full bg-primary text-primary-foreground"
              : "grid size-20 place-items-center rounded-full border-2 border-dashed border-muted-foreground/40 text-muted-foreground group-hover:border-primary group-hover:text-primary"
          }
        >
          <Check className="size-9" />
        </motion.span>
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          {isChecked ? t("done") : t("mark")} <KeyCap>Space</KeyCap>
        </span>
      </button>
    </div>
  );
}

/** The quiet closing moment, then on to the relevant view. */
export function DoneStep({ returnTo }: { returnTo: string }) {
  const t = useTranslations("routines.done");
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const { data } = useRunner();
  const key = isBuiltinKey(data.key) ? data.key : null;
  const Icon = key ? ICONS[key] : ListChecks;
  const landing = key ? landingFor(key, returnTo) : returnTo;
  const go = useCallback(() => router.push(landing), [router, landing]);

  useEffect(() => {
    const timer = setTimeout(go, LANDING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [go]);
  useStepKeys((e) => {
    if (e.key !== "Enter" && e.key !== "Escape") return false;
    go();
    return true;
  });

  return (
    <div className="flex flex-col items-center gap-10 pt-10">
      <div className="relative grid size-28 place-items-center">
        {!reduceMotion &&
          [0, 1].map((i) => (
            <motion.span
              key={i}
              className="absolute inset-0 rounded-full bg-primary/15"
              initial={{ scale: 0.6, opacity: 0.9 }}
              animate={{ scale: 1.8, opacity: 0 }}
              transition={{ duration: 2.4, ease: "easeOut", delay: 0.2 + i * 0.7 }}
            />
          ))}
        <motion.span
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 110, damping: 13 }}
          className="relative grid size-24 place-items-center rounded-full bg-accent text-primary"
        >
          <Icon className="size-10" />
        </motion.span>
      </div>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.6 }}>
        <StepHeading title={t(key ?? "custom")} />
      </motion.div>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1 }}>
        <Button variant="ghost" onClick={go} className="h-11 gap-2 text-muted-foreground">
          {t("continue")} <KeyCap>↵</KeyCap>
        </Button>
      </motion.div>
    </div>
  );
}
