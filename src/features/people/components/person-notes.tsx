"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { updatePerson } from "../actions";

const SAVE_DELAY_MS = 800;

const MARKDOWN = cn(
  "[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground",
  "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_h1]:text-base [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-medium",
  "[&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1.5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-2",
  "[&_ul]:list-disc [&_ul]:pl-5 [&_input[type=checkbox]]:mr-1.5 [&_li:has(input)]:list-none",
);

/** Markdown notes about a person: click to edit, saves after a pause, on blur and when leaving. */
export function PersonNotes({ personId, notes }: { personId: string; notes: string }) {
  const t = useTranslations("people.person");
  const tw = useTranslations("people.waiting");
  const [draft, setDraft] = useState(notes);
  const [saved, setSaved] = useState(notes);
  const [editing, setEditing] = useState(notes.trim() === "");
  const [justSaved, setJustSaved] = useState(false);
  const pending = useRef<string | null>(null);

  async function persist(value: string) {
    if (value === saved) return;
    pending.current = value;
    const res = await updatePerson(personId, { notes: value });
    if (pending.current !== value) return; // a newer save is on its way
    pending.current = null;
    if (!res.ok) return void toast.error(tw("error"));
    setSaved(value);
    setJustSaved(true);
  }

  useEffect(() => {
    if (draft === saved) return;
    const timer = setTimeout(() => void persist(draft), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  });

  // Leaving the page within the save delay would drop the last words: flush them on unmount.
  const latest = useRef({ draft, saved });
  useEffect(() => {
    latest.current = { draft, saved };
  });
  useEffect(
    () => () => {
      const { draft: d, saved: s } = latest.current;
      if (d !== s) void updatePerson(personId, { notes: d });
    },
    [personId],
  );

  useEffect(() => {
    if (!justSaved) return;
    const timer = setTimeout(() => setJustSaved(false), 1500);
    return () => clearTimeout(timer);
  }, [justSaved]);

  return (
    <section className="space-y-1.5">
      <div className="flex min-h-8 items-center gap-2 px-1">
        <h2 className="text-sm font-medium text-muted-foreground">{t("notes")}</h2>
        <span
          className={cn("text-xs text-muted-foreground/70 transition-opacity", justSaved ? "opacity-100" : "opacity-0")}
          aria-live="polite"
        >
          {justSaved ? t("saved") : ""}
        </span>
      </div>
      {editing ? (
        <Textarea
          value={draft}
          autoFocus={notes.trim() !== ""}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            void persist(draft);
            if (draft.trim()) setEditing(false);
          }}
          placeholder={t("notesPlaceholder")}
          className="min-h-36 resize-y rounded-xl"
        />
      ) : (
        <div
          role="button"
          tabIndex={0}
          onClick={(e) => {
            if (!(e.target as HTMLElement).closest("a")) setEditing(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target === e.currentTarget) {
              e.preventDefault();
              setEditing(true);
            }
          }}
          aria-label={t("editNotes")}
          className={cn(
            "cursor-text rounded-xl px-2 py-1 text-sm leading-relaxed transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/30",
            MARKDOWN,
          )}
        >
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{ a: (props) => <a {...props} target="_blank" rel="noreferrer noopener" /> }}
          >
            {draft}
          </ReactMarkdown>
        </div>
      )}
    </section>
  );
}
