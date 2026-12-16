"use client";

import { CalendarClock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Row, Section } from "@/features/settings/section";
import { getTimedWindow, saveMindfulSettings } from "./actions";
import { INTERVAL_OPTIONS, MOMENT_KINDS, type MindfulSettings, type MomentKind } from "./lib/schedule";
import { notifySupport, patchMindfulSettings, setNotifyEnabled, useNotifyEnabled, type NotifySupport } from "./store";

const DAYS = [0, 1, 2, 3, 4, 5, 6] as const;
const noopSubscribe = () => () => {};

/**
 * Settings card for mindful moment reminders. Reminders, hours and days are per account and save
 * right away; browser notifications are per device.
 */
export function MindfulSettingsCard({ initial, weekStartsOn }: { initial: MindfulSettings; weekStartsOn: number }) {
  const t = useTranslations("mindful");
  const ts = useTranslations("settings");
  const [settings, setSettings] = useState(initial);
  const [windowStart, setWindowStart] = useState(initial.windowStart);
  const [windowEnd, setWindowEnd] = useState(initial.windowEnd);
  const [, startTransition] = useTransition();
  const latest = useRef(settings);
  useEffect(() => {
    latest.current = settings;
  });
  /** The span of today's timed tasks, offered as the window in one tap (null: none today). */
  const [timed, setTimed] = useState<{ windowStart: string; windowEnd: string } | null>(null);
  useEffect(() => {
    let live = true;
    void getTimedWindow().then(
      (w) => live && setTimed(w),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  function save(next: MindfulSettings, onSaved?: (previous: MindfulSettings) => void) {
    const previous = settings;
    setSettings(next);
    setWindowStart(next.windowStart);
    setWindowEnd(next.windowEnd);
    patchMindfulSettings(next);
    startTransition(async () => {
      const res = await saveMindfulSettings(next).catch(() => ({ ok: false as const, error: "network" }));
      if (res.ok) {
        if (onSaved) onSaved(previous);
        else toast.success(ts("saved"), { id: "settings-saved", duration: 1500 });
        return;
      }
      setSettings(previous);
      setWindowStart(previous.windowStart);
      setWindowEnd(previous.windowEnd);
      patchMindfulSettings(previous);
      toast.error(ts("saveError"));
    });
  }

  const setReminder = (kind: MomentKind, patch: Partial<MindfulSettings["reminders"][MomentKind]>) =>
    save({ ...settings, reminders: { ...settings.reminders, [kind]: { ...settings.reminders[kind], ...patch } } });

  function saveWindow(key: "windowStart" | "windowEnd", value: string) {
    if (!/^\d{2}:\d{2}$/.test(value) || value === settings[key]) return;
    save({ ...settings, [key]: value });
  }

  /** One tap: the window becomes today's timed span; the fields stay editable, and undo puts it back. */
  function applyTimedWindow() {
    if (!timed) return;
    save({ ...settings, ...timed }, (previous) =>
      toast(t("settings.timedApplied", { from: timed.windowStart, to: timed.windowEnd }), {
        action: {
          label: t("undo"),
          onClick: () => save({ ...latest.current, windowStart: previous.windowStart, windowEnd: previous.windowEnd }),
        },
      }),
    );
  }
  const showTimed = timed && (timed.windowStart !== settings.windowStart || timed.windowEnd !== settings.windowEnd);

  const orderedDays = [...DAYS.slice(weekStartsOn), ...DAYS.slice(0, weekStartsOn)];

  return (
    <Section id="mindful" title={t("settings.title")} description={t("settings.description")}>
      {MOMENT_KINDS.map((kind) => {
        const r = settings.reminders[kind];
        const options = (INTERVAL_OPTIONS as readonly number[]).includes(r.everyMin)
          ? INTERVAL_OPTIONS
          : [...INTERVAL_OPTIONS, r.everyMin].sort((a, b) => a - b);
        return (
          <Row key={kind} label={t(`kinds.${kind}`)} htmlFor={`mindful-${kind}`}>
            <div className="flex items-center gap-3">
              <Select value={String(r.everyMin)} onValueChange={(v) => setReminder(kind, { everyMin: Number(v) })} disabled={!r.on}>
                <SelectTrigger className="h-10! w-full sm:w-40" aria-label={t("settings.everyLabel", { kind: t(`kinds.${kind}`) })}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {options.map((min) => (
                    <SelectItem key={min} value={String(min)}>
                      {t("settings.every", { count: min })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Switch id={`mindful-${kind}`} checked={r.on} onCheckedChange={(on) => setReminder(kind, { on })} />
            </div>
          </Row>
        );
      })}

      <Row label={t("settings.window")} hint={t("settings.windowHint")}>
        <div className="flex w-full flex-col items-start gap-1.5 sm:w-auto sm:items-end">
          <div className="flex w-full items-center gap-2">
            <Input
              type="time"
              aria-label={t("settings.window")}
              value={windowStart}
              onChange={(e) => setWindowStart(e.target.value)}
              onBlur={() => saveWindow("windowStart", windowStart)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              className="h-10 w-full sm:w-32"
            />
            <span className="text-sm text-muted-foreground">{t("settings.windowTo")}</span>
            <Input
              type="time"
              aria-label={t("settings.windowTo")}
              value={windowEnd}
              onChange={(e) => setWindowEnd(e.target.value)}
              onBlur={() => saveWindow("windowEnd", windowEnd)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              className="h-10 w-full sm:w-32"
            />
          </div>
          {showTimed && (
            <Button variant="ghost" size="sm" className="-mx-2 h-9 font-normal text-muted-foreground" onClick={applyTimedWindow}>
              <CalendarClock /> {t("settings.useTimed", { from: timed.windowStart, to: timed.windowEnd })}
            </Button>
          )}
        </div>
      </Row>

      <Row label={t("settings.days")}>
        <ToggleGroup
          type="multiple"
          variant="outline"
          spacing={0}
          value={settings.days.map(String)}
          onValueChange={(values) => save({ ...settings, days: values.map(Number).sort() })}
          aria-label={t("settings.days")}
        >
          {orderedDays.map((d) => (
            <ToggleGroupItem key={d} value={String(d)} className="h-10 px-2.5" aria-label={ts(`days.${d}`)}>
              {t(`settings.daysShort.${d}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Row>

      <NotificationsRow />

      <p className="pt-4 text-xs text-muted-foreground">{t("settings.skipsWhen")}</p>
    </Section>
  );
}

/** Per device: also notify from a background tab (asks the browser for permission on the first tap). */
function NotificationsRow() {
  const t = useTranslations("mindful.settings");
  const enabled = useNotifyEnabled();
  const support = useSyncExternalStore<NotifySupport>(noopSubscribe, notifySupport, () => "unsupported");
  const [permission, setPermission] = useState<NotifySupport | null>(null);
  const state = permission ?? support;

  async function toggle(on: boolean) {
    if (!on) return setNotifyEnabled(false);
    if (state === "default") {
      const answer = await Notification.requestPermission().catch(() => "denied" as const);
      setPermission(answer);
      if (answer !== "granted") return;
    }
    setNotifyEnabled(true);
  }

  const hint =
    state === "unsupported" ? t("notificationsUnsupported") : state === "denied" ? t("notificationsBlocked") : t("notificationsHint");

  return (
    <Row label={t("notifications")} htmlFor="mindful-notify" hint={hint}>
      <Switch
        id="mindful-notify"
        checked={enabled && state === "granted"}
        disabled={state === "unsupported" || state === "denied"}
        onCheckedChange={(on) => void toggle(on)}
      />
    </Row>
  );
}
