"use client";

import { Eye, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { updateProject } from "../actions";
import { Markdown } from "../components/markdown";
import { ProjectAi } from "./project-ai";

const SAVE_DELAY_MS = 800;
type SaveState = "idle" | "saving" | "saved" | "error";

/** Markdown notes with an edit/preview toggle; saves after a pause, on blur and when leaving. */
export function ProjectNotes({
  projectId,
  notes,
  summary,
  summaryNotesHash,
  today,
}: {
  projectId: string;
  notes: string;
  summary: string | null;
  summaryNotesHash: string | null;
  today: string;
}) {
  const t = useTranslations("projects.notes");
  const [mode, setMode] = useState<"edit" | "preview">(notes.trim() ? "preview" : "edit");
  const [draft, setDraft] = useState(notes);
  const [saved, setSaved] = useState(notes);
  const [synced, setSynced] = useState(notes);
  const [state, setState] = useState<SaveState>("idle");
  const latest = useRef({ draft, saved });
  useEffect(() => {
    latest.current = { draft, saved };
  });

  // Adopt outside changes while not mid-edit.
  if (notes !== synced) {
    setSynced(notes);
    if (draft === saved) {
      setDraft(notes);
      setSaved(notes);
    }
  }

  async function save(value: string) {
    if (value === latest.current.saved) return;
    setState("saving");
    const res = await updateProject(projectId, { notes: value });
    if (res.ok) {
      setSaved(value);
      setState("saved");
    } else setState("error");
  }
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  useEffect(() => {
    if (draft === saved) return;
    const timer = setTimeout(() => void saveRef.current(draft), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, saved]);

  // Flush unsaved text when the tab/page unmounts.
  useEffect(
    () => () => {
      const { draft: d, saved: s } = latest.current;
      if (d !== s) void updateProject(projectId, { notes: d });
    },
    [projectId],
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-muted p-[3px]" role="group">
          {(["edit", "preview"] as const).map((m) => (
            <Button
              key={m}
              variant="ghost"
              size="sm"
              aria-pressed={mode === m}
              onClick={() => {
                if (m === "preview") void save(draft);
                setMode(m);
              }}
              className={cn("h-7 text-muted-foreground", mode === m && "bg-background text-foreground shadow-sm hover:bg-background")}
            >
              {m === "edit" ? <Pencil /> : <Eye />}
              {t(m)}
            </Button>
          ))}
        </div>
        <span aria-live="polite" className={cn("text-xs text-muted-foreground", state === "error" && "text-destructive")}>
          {state === "saving" ? t("saving") : state === "saved" ? t("saved") : state === "error" ? t("error") : null}
        </span>
      </div>
      {mode === "edit" ? (
        <Textarea
          value={draft}
          autoFocus={notes.trim() !== ""}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void save(draft)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              void save(draft);
              setMode("preview");
            }
          }}
          placeholder={t("placeholder")}
          className="min-h-64 resize-y rounded-xl p-4 font-mono text-sm leading-relaxed md:text-sm"
        />
      ) : draft.trim() ? (
        <div
          onDoubleClick={() => setMode("edit")}
          className="rounded-xl border border-border/70 px-4 py-3"
        >
          <Markdown>{draft}</Markdown>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          {t("empty")}
        </p>
      )}
      <ProjectAi
        projectId={projectId}
        notes={draft}
        initialSummary={summary}
        initialNotesHash={summaryNotesHash}
        today={today}
      />
    </div>
  );
}
