"use client";

import { format, parseISO } from "date-fns";
import { CircleDashed, NotebookPen, Pencil, Plus, Scale, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import type { MenuContent } from "@/components/item-menu/menu";
import { useItemMenu } from "@/components/item-menu/use-item-menu";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  createDecision,
  deleteDecision,
  restoreDecision,
  updateDecision,
  type DecisionInput,
} from "../actions";
import { Markdown } from "../components/markdown";
import { DECISION_STATUSES, type DecisionStatus } from "../lib/colors";
import type { DecisionView } from "../lib/types";

const STATUS_STYLE: Record<DecisionStatus, string> = {
  proposed: "bg-chart-3/15 text-foreground/80",
  accepted: "bg-accent text-accent-foreground",
  superseded: "bg-muted text-muted-foreground line-through decoration-muted-foreground/50",
};

const sortDecisions = (list: DecisionView[]) =>
  [...list].sort((a, b) => {
    if (a.decidedAt !== b.decidedAt) {
      if (!a.decidedAt) return -1;
      if (!b.decidedAt) return 1;
      return a.decidedAt < b.decidedAt ? 1 : -1;
    }
    return a.createdAt < b.createdAt ? 1 : -1;
  });

type Editing = { mode: "new" } | { mode: "edit"; decision: DecisionView } | null;

/** ADR-lite decisions log: status badge, date, context and decision; superseded entries are muted. */
export function DecisionsLog({ projectId, decisions, today }: { projectId: string; decisions: DecisionView[]; today: string }) {
  const t = useTranslations("projects.decisions");
  const router = useRouter();
  const [list, setList] = useState(decisions);
  const [synced, setSynced] = useState(decisions);
  if (decisions !== synced) {
    setSynced(decisions);
    setList(decisions);
  }
  const [editing, setEditing] = useState<Editing>(null);

  async function change(decision: DecisionView, input: DecisionInput) {
    const prev = list;
    setList((l) => l.map((d) => (d.id === decision.id ? { ...d, ...input, title: input.title.trim() } : d)));
    const res = await updateDecision(decision.id, input);
    if (res.ok) return true;
    setList(prev);
    toast.error(t("error"));
    return false;
  }

  /** From the menu: accepting fills in today like the form does; one undo takes back both. */
  async function changeStatus(decision: DecisionView, status: DecisionStatus) {
    if (status === decision.status) return;
    const { title, context, decision: text, decidedAt } = decision;
    const before: DecisionInput = { title, context, decision: text, status: decision.status, decidedAt };
    const saved = await change(decision, { ...before, status, decidedAt: status === "accepted" ? (decidedAt ?? today) : decidedAt });
    if (saved) toast(t("statusChanged", { status: t(`status.${status}`) }), { action: { label: t("undo"), onClick: () => void change(decision, before) } });
  }

  const menuFor = (d: DecisionView): MenuContent => ({
    title: d.title,
    about: t(`status.${d.status}`),
    groups: [
      [
        { id: "edit", label: t("menuEdit"), icon: Pencil, onSelect: () => setEditing({ mode: "edit", decision: d }) },
        {
          id: "status",
          label: t("fieldStatus"),
          icon: CircleDashed,
          items: DECISION_STATUSES.map((s) => ({ id: s, label: t(`status.${s}`), checked: s === d.status, onSelect: () => void changeStatus(d, s) })),
        },
        ...(d.meeting ? [{ id: "meeting", label: t("menuMeeting"), icon: NotebookPen, onSelect: () => router.push(`/meetings/${d.meeting!.id}`) }] : []),
      ],
      [{ id: "delete", label: t("delete"), icon: Trash2, destructive: true, onSelect: () => void remove(d) }],
    ],
  });

  async function submit(input: DecisionInput) {
    const target = editing;
    setEditing(null);
    if (target?.mode === "edit") {
      await change(target.decision, input);
      return;
    }
    const temp: DecisionView = {
      id: `temp-${Date.now()}`,
      projectId,
      ...input,
      title: input.title.trim(),
      createdAt: new Date().toISOString(),
      meeting: null,
    };
    setList((l) => [...l, temp]);
    const res = await createDecision(projectId, input);
    setList((l) => (res.ok ? l.map((d) => (d.id === temp.id ? res.data : d)) : l.filter((d) => d.id !== temp.id)));
    if (!res.ok) toast.error(t("error"));
  }

  async function remove(decision: DecisionView) {
    setEditing(null);
    setList((l) => l.filter((d) => d.id !== decision.id));
    const res = await deleteDecision(decision.id);
    if (!res.ok) {
      setList((l) => [...l, decision]);
      return void toast.error(t("error"));
    }
    toast(t("deleted"), {
      action: {
        label: t("undo"),
        onClick: async () => {
          setList((l) => [...l, res.data]);
          const restored = await restoreDecision(res.data);
          if (!restored.ok) {
            setList((l) => l.filter((d) => d.id !== res.data.id));
            toast.error(t("error"));
          }
        },
      },
    });
  }

  const sorted = sortDecisions(list);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="px-1 text-sm font-medium text-muted-foreground">{t("title")}</h2>
        <Button variant="ghost" size="sm" onClick={() => setEditing({ mode: "new" })}>
          <Plus /> {t("add")}
        </Button>
      </div>

      {sorted.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
          <Scale className="size-5" />
          <p className="max-w-xs">{t("empty")}</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {sorted.map((d) => (
            <DecisionItem key={d.id} menu={d.id.startsWith("temp-") ? undefined : () => menuFor(d)}>
              <button
                type="button"
                disabled={d.id.startsWith("temp-")}
                onClick={() => setEditing({ mode: "edit", decision: d })}
                className={cn(
                  "w-full space-y-2 rounded-xl border border-border/70 bg-card px-4 py-3 text-left transition-colors outline-none hover:border-border hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/30",
                  d.status === "superseded" && "opacity-60",
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATUS_STYLE[d.status])}>
                    {t(`status.${d.status}`)}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {d.decidedAt ? format(parseISO(d.decidedAt), "d MMM yyyy") : t("undated")}
                  </span>
                  {d.meeting && (
                    <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                      <NotebookPen className="size-3 shrink-0" />
                      <span className="truncate">{t("fromMeeting", { title: d.meeting.title || t("untitledMeeting") })}</span>
                    </span>
                  )}
                </div>
                <div className={cn("font-medium", d.status === "superseded" && "text-muted-foreground")}>{d.title}</div>
                {d.decision.trim() && (
                  <div className="text-muted-foreground">
                    <Markdown className="line-clamp-3">{d.decision}</Markdown>
                  </div>
                )}
              </button>
            </DecisionItem>
          ))}
        </ul>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          {editing && (
            <DecisionForm
              key={editing.mode === "edit" ? editing.decision.id : "new"}
              initial={editing.mode === "edit" ? editing.decision : null}
              today={today}
              onSubmit={(input) => void submit(input)}
              onCancel={() => setEditing(null)}
              onDelete={editing.mode === "edit" ? () => void remove(editing.decision) : undefined}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DecisionItem({ menu, children }: { menu?: () => MenuContent; children: React.ReactNode }) {
  const itemMenu = useItemMenu(menu);
  return <li {...itemMenu.props}>{children}</li>;
}

function DecisionForm({
  initial,
  today,
  onSubmit,
  onCancel,
  onDelete,
}: {
  initial: DecisionView | null;
  today: string;
  onSubmit: (input: DecisionInput) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const t = useTranslations("projects.decisions");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [context, setContext] = useState(initial?.context ?? "");
  const [decision, setDecision] = useState(initial?.decision ?? "");
  const [status, setStatus] = useState<DecisionStatus>(initial?.status ?? "proposed");
  const [decidedAt, setDecidedAt] = useState(initial?.decidedAt ?? "");

  function changeStatus(next: DecisionStatus) {
    setStatus(next);
    // Accepting usually happens today: fill the date if it's empty.
    if (next === "accepted" && !decidedAt) setDecidedAt(today);
  }

  function submit() {
    if (!title.trim()) return;
    onSubmit({ title: title.trim(), context, decision, status, decidedAt: decidedAt || null });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          submit();
        }
      }}
      className="grid gap-4"
    >
      <DialogHeader>
        <DialogTitle>{initial ? t("dialogEdit") : t("dialogNew")}</DialogTitle>
        <DialogDescription>{t("dialogDescription")}</DialogDescription>
      </DialogHeader>

      <div className="grid gap-1.5">
        <Label htmlFor="decision-title">{t("fieldTitle")}</Label>
        <Input
          id="decision-title"
          autoFocus
          value={title}
          maxLength={300}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("titlePlaceholder")}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="decision-context">{t("fieldContext")}</Label>
        <Textarea
          id="decision-context"
          value={context}
          onChange={(e) => setContext(e.target.value)}
          placeholder={t("contextPlaceholder")}
          className="max-h-48 min-h-20"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="decision-decision">{t("fieldDecision")}</Label>
        <Textarea
          id="decision-decision"
          value={decision}
          onChange={(e) => setDecision(e.target.value)}
          placeholder={t("decisionPlaceholder")}
          className="max-h-48 min-h-20"
        />
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="grid gap-1.5">
          <span className="text-sm font-medium" id="decision-status">
            {t("fieldStatus")}
          </span>
          <div role="radiogroup" aria-labelledby="decision-status" className="inline-flex rounded-lg bg-muted p-[3px]">
            {DECISION_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={status === s}
                onClick={() => changeStatus(s)}
                className={cn(
                  "h-7 rounded-md px-2.5 text-[0.8rem] font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  status === s && "bg-background text-foreground shadow-sm",
                )}
              >
                {t(`status.${s}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="decision-date">{t("fieldDate")}</Label>
          <Input
            id="decision-date"
            type="date"
            value={decidedAt}
            onChange={(e) => setDecidedAt(e.target.value)}
            className="h-8 w-auto"
          />
        </div>
      </div>

      <DialogFooter className="items-center sm:justify-between">
        {onDelete ? (
          <Button type="button" variant="ghost" size="sm" onClick={onDelete} className="text-muted-foreground hover:text-destructive">
            <Trash2 /> {t("delete")}
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={!title.trim()}>
            {t("save")}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}
