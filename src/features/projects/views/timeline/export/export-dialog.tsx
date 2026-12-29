"use client";

import { ChevronLeft, ChevronRight, Download, FileText, ImageIcon, LoaderCircle, Presentation } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { projectColor } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { DETAILS, extentOf, isISODate, planRange, sortPhases, spanDays, type Detail, type ISODate, type TimelineModel, type TimelineTask } from "../../../lib/timeline";
import {
  customRange,
  detailFits,
  drawTimeline,
  EXPORT_PARTS,
  EXPORT_STYLES,
  exportDetail,
  exportFileName,
  hasRows,
  inRange,
  type DayWindow,
  type ExportEnv,
  type ExportOptions,
  type ExportPage,
  type ExportPart,
  type ExportStyle,
} from "../../../lib/timeline-export";
import { formatDay, headerLabel } from "../../../lib/timeline-labels";
import { download, measureText, paint, toHex, toPdf, toPng, toPptx } from "./render";

const FORMATS = ["pdf", "pptx", "png"] as const;
type Format = (typeof FORMATS)[number];
const FORMAT_ICON = { pdf: FileText, pptx: Presentation, png: ImageIcon } satisfies Record<Format, unknown>;
/** A4 landscape, a 16:9 slide, and an image that is as tall as the plan. */
const PAGE: Record<Format, ExportOptions["page"]> = {
  pdf: { w: 1280, h: 905, grow: false },
  pptx: { w: 1280, h: 720, grow: false },
  png: { w: 1280, h: 720, grow: true },
};

type RangeChoice = "all" | "visible" | "custom";

const KEY = "pebble.timeline-export";
type Remembered = { format: Format; style: ExportStyle; parts: ExportPart[] };

/** The last look on this device (never what was exported). */
function remembered(): Remembered {
  const fallback: Remembered = { format: "pdf", style: "soft", parts: ["dates", "progress", "milestones", "links", "today"] };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Remembered> | null;
    return {
      format: FORMATS.find((f) => f === saved?.format) ?? fallback.format,
      style: EXPORT_STYLES.find((s) => s === saved?.style) ?? fallback.style,
      parts: Array.isArray(saved?.parts) ? EXPORT_PARTS.filter((p) => saved.parts!.includes(p)) : fallback.parts,
    };
  } catch {
    return fallback;
  }
}

/** Export the timeline: pick the format, look, days, zoom and phases next to a live preview. */
export function TimelineExportDialog({
  title: projectName,
  model,
  visible,
  zoom,
  today,
  weekStartsOn,
  onClose,
}: {
  title: string;
  model: TimelineModel & { tasks: TimelineTask[] };
  /** The days on screen when the dialog was opened. */
  visible: DayWindow;
  /** The zoom of the chart, used when the visible part is exported. */
  zoom: Detail;
  today: ISODate;
  weekStartsOn: number;
  onClose: () => void;
}) {
  const t = useTranslations("projects.timeline");
  const locale = useLocale();
  const [initial] = useState(remembered);
  const [format, setFormat] = useState(initial.format);
  const [style, setStyle] = useState(initial.style);
  const [parts, setParts] = useState<ReadonlySet<ExportPart>>(() => new Set(initial.parts));
  const [title, setTitle] = useState(projectName);
  const [choice, setChoice] = useState<RangeChoice>("all");
  const [custom, setCustom] = useState<DayWindow>(visible);
  const [wanted, setWanted] = useState<Detail | "auto">("auto");
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [pageAt, setPageAt] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ format, style, parts: [...parts] } satisfies Remembered));
    } catch {
      // Storage can be unavailable (private mode); the choice then lasts until the dialog closes.
    }
  }, [format, style, parts]);

  const phases = useMemo(() => sortPhases(model.phases), [model.phases]);

  const { range, caption } = useMemo<{ range: DayWindow; caption: DayWindow }>(() => {
    if (choice === "visible") return { range: visible, caption: visible };
    if (choice === "custom") {
      const own = customRange(custom.start, custom.end);
      return { range: own, caption: own };
    }
    const known = new Set(model.phases.map((p) => p.id));
    const items = [
      ...model.phases.filter((p) => !hidden.has(p.id)),
      ...model.milestones
        .filter((m) => parts.has("milestones") && !(m.phaseId && known.has(m.phaseId) && hidden.has(m.phaseId)))
        .map((m) => ({ startDate: m.date, endDate: m.date })),
    ];
    const whole = planRange(items, today);
    return { range: whole, caption: extentOf(items) ?? whole };
  }, [choice, visible, custom, model, hidden, parts, today]);
  const days = spanDays(range.start, range.end);
  const detail = exportDetail(wanted, range);

  const env = useMemo<ExportEnv>(
    () => ({
      measure: measureText,
      color: (name) => toHex(projectColor(name)),
      header: (d, row, day, wide) => headerLabel(locale, (n) => t("quarter", { n }), d, row, day, wide),
      day: (day, year) => formatDay(locale, day, { day: "numeric", month: "short", ...(year && { year: "numeric" }) }),
      text: { today: t("today"), milestones: t("milestonesRow"), page: (n, total) => t("export.page", { n, total }) },
      today,
      weekStartsOn,
    }),
    [locale, t, today, weekStartsOn],
  );

  const options = useMemo<ExportOptions>(
    () => ({ title: title.trim() || projectName, style, range, caption, detail, hidden, parts, page: PAGE[format] }),
    [title, projectName, style, range, caption, detail, hidden, parts, format],
  );
  // Typing and ticking stay instant; the drawings follow.
  const drawn = useDeferredValue(options);
  const pages = useMemo(() => drawTimeline(model, drawn, env), [model, drawn, env]);
  const swatches = useMemo(
    () => EXPORT_STYLES.map((s) => ({ style: s, page: drawTimeline(model, { ...drawn, style: s, page: PAGE.pptx }, env)[0]! })),
    [model, drawn, env],
  );
  const something = hasRows(model, options);
  const at = Math.min(pageAt, pages.length - 1);

  async function save() {
    setSaving(true);
    try {
      const fresh = drawTimeline(model, options, env);
      const blob = format === "pdf" ? await toPdf(fresh, options.title) : format === "pptx" ? await toPptx(fresh, options.title) : await toPng(fresh[0]!);
      const name = exportFileName(options.title, format);
      download(blob, name);
      toast.success(t("export.done", { name }));
      onClose();
    } catch {
      toast.error(t("export.failed"));
    } finally {
      setSaving(false);
    }
  }

  const toggle = <T,>(set: ReadonlySet<T>, value: T): ReadonlySet<T> => {
    const next = new Set(set);
    if (!next.delete(value)) next.add(value);
    return next;
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[min(94dvh,56rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(76rem,calc(100%-2rem))] md:h-[min(92dvh,50rem)] md:flex-row">
        {/* Preview */}
        <div className="flex min-h-0 min-w-0 shrink-0 flex-col bg-muted/50 p-4 md:flex-1 md:p-6">
          <DialogTitle className="text-base">{t("export.title")}</DialogTitle>
          <DialogDescription className="mt-1 text-xs max-md:sr-only">{t(`export.about.${format}`)}</DialogDescription>
          <div className="flex min-h-0 flex-1 items-center justify-center pt-3 md:py-4">
            {something ? (
              <Drawing
                page={pages[at]!}
                scale={1.75}
                label={t("export.preview")}
                className="max-h-[34dvh] rounded-md shadow-md ring-1 ring-foreground/10 md:max-h-full"
              />
            ) : (
              <p className="max-w-xs py-10 text-center text-sm text-muted-foreground">{t("export.nothing")}</p>
            )}
          </div>
          {something && pages.length > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2 text-xs text-muted-foreground tabular-nums">
              <Button size="icon-sm" variant="ghost" disabled={at === 0} onClick={() => setPageAt(at - 1)} aria-label={t("export.previousPage")}>
                <ChevronLeft />
              </Button>
              {t("export.page", { n: at + 1, total: pages.length })}
              <Button size="icon-sm" variant="ghost" disabled={at === pages.length - 1} onClick={() => setPageAt(at + 1)} aria-label={t("export.nextPage")}>
                <ChevronRight />
              </Button>
            </div>
          )}
        </div>

        {/* Choices */}
        <div className="flex min-h-0 flex-1 flex-col border-t md:w-88 md:flex-none md:border-t-0 md:border-l md:pt-10">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 md:pt-1">
            <Section label={t("export.format")}>
              <Segments value={format} onChange={setFormat} label={t("export.format")} options={FORMATS.map((f) => ({ value: f, label: t(`export.formats.${f}`), icon: FORMAT_ICON[f] }))} />
            </Section>

            <Section label={t("export.style")}>
              <div role="group" aria-label={t("export.style")} className="grid grid-cols-3 gap-2">
                {swatches.map((s) => (
                  <button
                    key={s.style}
                    type="button"
                    aria-pressed={style === s.style}
                    onClick={() => setStyle(s.style)}
                    className={cn(
                      "group/style rounded-lg p-1 text-xs text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40",
                      style === s.style && "bg-accent text-accent-foreground",
                    )}
                  >
                    <Drawing
                      page={s.page}
                      scale={0.25}
                      className={cn("w-full rounded ring-1 ring-foreground/10 transition-shadow", style === s.style && "ring-2 ring-primary")}
                    />
                    <span className="mt-1 block font-medium">{t(`export.styles.${s.style}`)}</span>
                  </button>
                ))}
              </div>
            </Section>

            <Section label={t("export.heading")}>
              <Input value={title} maxLength={120} aria-label={t("export.heading")} placeholder={projectName} onChange={(e) => setTitle(e.target.value)} />
            </Section>

            <Section label={t("export.range")}>
              <Segments
                value={choice}
                onChange={(next) => {
                  // Start fine-tuning from what was shown a moment ago.
                  if (next === "custom") setCustom(range);
                  if (next === "visible" && wanted === "auto") setWanted(zoom);
                  if (next === "all") setWanted("auto");
                  setChoice(next);
                }}
                label={t("export.range")}
                options={(["all", "visible", "custom"] as const).map((v) => ({ value: v, label: t(`export.ranges.${v}`) }))}
              />
              {choice === "custom" ? (
                <div className="grid grid-cols-2 gap-2">
                  {(["start", "end"] as const).map((edge) => (
                    <input
                      key={edge}
                      type="date"
                      aria-label={t(edge === "start" ? "export.from" : "export.to")}
                      className="h-9 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
                      value={custom[edge]}
                      min="2000-01-01"
                      max="2100-12-31"
                      onChange={(e) => {
                        const day = e.target.value;
                        if (isISODate(day) && day >= "2000-01-01" && day <= "2100-12-31") setCustom((c) => ({ ...c, [edge]: day }));
                      }}
                    />
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground tabular-nums">
                  {env.day(caption.start, true)} – {env.day(caption.end, true)}
                </p>
              )}
            </Section>

            <Section label={t("zoom.label")}>
              <Segments
                small
                value={wanted === "auto" ? "auto" : detail}
                onChange={setWanted}
                label={t("zoom.label")}
                options={(["auto", ...[...DETAILS].reverse()] as const).map((z) => ({
                  value: z,
                  label: z === "auto" ? t("export.auto") : t(`zoom.${z}`),
                  disabled: z !== "auto" && !detailFits(z, days),
                  title: z !== "auto" && !detailFits(z, days) ? t("export.tooFine") : undefined,
                }))}
              />
            </Section>

            <Section label={t("export.show")}>
              <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                {EXPORT_PARTS.map((p) => (
                  <Tick key={p} checked={parts.has(p)} onChange={() => setParts(toggle(parts, p))}>
                    {t(`export.parts.${p}`)}
                  </Tick>
                ))}
              </div>
            </Section>

            {phases.length > 0 && (
              <Section
                label={t("export.phases")}
                action={
                  <button
                    type="button"
                    className="rounded text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40"
                    onClick={() => setHidden(hidden.size > 0 ? new Set() : new Set(phases.map((p) => p.id)))}
                  >
                    {t(hidden.size > 0 ? "export.showAll" : "export.hideAll")}
                  </button>
                }
              >
                <div className="space-y-0.5">
                  {phases.map((p) => {
                    const outside = !inRange(range, p.startDate, p.endDate);
                    return (
                      <Tick key={p.id} checked={!hidden.has(p.id)} onChange={() => setHidden(toggle(hidden, p.id))}>
                        <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: projectColor(p.color) }} />
                        <span className={cn("truncate", hidden.has(p.id) && "text-muted-foreground")} title={p.name}>
                          {p.name}
                        </span>
                        {outside && !hidden.has(p.id) && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{t("export.outside")}</span>}
                      </Tick>
                    );
                  })}
                </div>
              </Section>
            )}
          </div>
          <div className="flex shrink-0 justify-end gap-2 border-t p-3">
            <Button variant="ghost" onClick={onClose}>
              {t("export.cancel")}
            </Button>
            <Button onClick={() => void save()} disabled={!something || saving}>
              {saving ? <LoaderCircle className="animate-spin" /> : <Download />}
              {t("export.save", { format: t(`export.formats.${format}`) })}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Drawing({ page, scale, className, label }: { page: ExportPage; scale: number; className?: string; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    // A very tall image keeps its preview within what a canvas may be.
    if (ref.current) paint(ref.current, page, Math.min(scale, 8000 / page.h));
  }, [page, scale]);
  return <canvas ref={ref} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} className={cn("block max-w-full", className)} />;
}

function Section({ label, action, children }: { label: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium text-muted-foreground">{label}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Segments<V extends string>({
  value,
  onChange,
  options,
  label,
  small,
}: {
  value: V;
  onChange: (value: V) => void;
  options: { value: V; label: string; icon?: React.ComponentType<{ className?: string }>; disabled?: boolean; title?: string }[];
  label: string;
  small?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg bg-muted p-0.5">
      {options.map(({ value: v, label: text, icon: Icon, disabled, title }) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          disabled={disabled}
          title={title}
          onClick={() => onChange(v)}
          className={cn(
            "inline-flex h-8 min-w-0 flex-auto items-center justify-center gap-1.5 rounded-md px-1.5 text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 disabled:opacity-40 disabled:hover:text-muted-foreground",
            small ? "text-xs" : "text-sm",
            value === v && "bg-background text-foreground shadow-xs",
          )}
        >
          {Icon && <Icon className="size-4 shrink-0" />}
          <span className="truncate">{text}</span>
        </button>
      ))}
    </div>
  );
}

function Tick({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: React.ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-center gap-2 rounded-md text-sm">
      <Checkbox id={id} checked={checked} onCheckedChange={onChange} />
      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1">
        {children}
      </label>
    </div>
  );
}
