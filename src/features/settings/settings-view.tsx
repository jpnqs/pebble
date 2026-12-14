"use client";

import { Keyboard, LocateFixed, Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { useShell } from "@/components/shell/shell-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PebblePhoneSettings } from "@/features/buddy/pebble-settings";
import { ConnectionsSettingsCard } from "@/features/connections/connections-settings";
import { MindfulSettingsCard } from "@/features/mindful/mindful-settings";
import type { MindfulSettings } from "@/features/mindful/lib/schedule";
import { MoodSettingsCard } from "@/features/mood/mood-settings";
import type { AiSettingsView } from "@/server/ai/config";
import { updateProfile, updateSettings, type SettingsPatch } from "./actions";
import { AiSettings } from "./ai-settings";
import { DeleteAccount } from "./delete-account";
import { NavSettingsCard } from "./nav-settings";
import { PasswordForm } from "./password-form";
import { Row, Section } from "./section";
import { TimezoneSelect } from "./timezone-select";

export type SettingsValues = {
  timezone: string;
  weekStartsOn: number;
  dailyCapacityMin: number;
  morningRoutineTime: string;
  eveningRoutineTime: string;
  weeklyReviewDay: number;
};

const DAYS = [0, 1, 2, 3, 4, 5, 6] as const;
/** 1–12 hours in half-hour steps, in minutes. */
const CAPACITY_OPTIONS = Array.from({ length: 23 }, (_, i) => 60 + i * 30);

const hhmm = (time: string) => time.slice(0, 5);
const noopSubscribe = () => () => {};

/** Settings page body: every field saves on its own with a small "Saved" toast. */
export function SettingsView({
  user,
  settings: initial,
  mindful,
  moodCheckIn,
  ai,
}: {
  user: { name: string; email: string };
  settings: SettingsValues;
  mindful: MindfulSettings;
  moodCheckIn: boolean;
  ai: AiSettingsView;
}) {
  const t = useTranslations("settings");
  const { setHelpOpen } = useShell();
  const { theme, setTheme } = useTheme();
  // next-themes only knows the theme on the client.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [, startTransition] = useTransition();

  const normalize = (s: SettingsValues) => ({
    ...s,
    morningRoutineTime: hhmm(s.morningRoutineTime),
    eveningRoutineTime: hhmm(s.eveningRoutineTime),
  });
  const [settings, setSettings] = useState(() => normalize(initial));
  const [name, setName] = useState(user.name);
  const [savedName, setSavedName] = useState(user.name);
  const [morning, setMorning] = useState(settings.morningRoutineTime);
  const [evening, setEvening] = useState(settings.eveningRoutineTime);

  // Server data changed elsewhere (e.g. the timezone prompt): adopt it.
  const initialKey = JSON.stringify(initial);
  const [seenKey, setSeenKey] = useState(initialKey);
  if (initialKey !== seenKey) {
    const next = normalize(initial);
    setSeenKey(initialKey);
    setSettings(next);
    setMorning(next.morningRoutineTime);
    setEvening(next.eveningRoutineTime);
  }

  // Deep links like /settings#planning: the section streams in after navigation, so scroll once mounted.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, []);

  function saved() {
    toast.success(t("saved"), { id: "settings-saved", duration: 1500 });
  }

  /** Optimistically apply a patch, save it, roll back on failure. */
  function save(patch: SettingsPatch & Partial<SettingsValues>) {
    const previous = settings;
    setSettings((s) => ({ ...s, ...patch }));
    startTransition(async () => {
      const res = await updateSettings(patch).catch(() => ({ ok: false as const, error: "network" }));
      if (res.ok) {
        saved();
        return;
      }
      setSettings(previous);
      setMorning(previous.morningRoutineTime);
      setEvening(previous.eveningRoutineTime);
      toast.error(t("saveError"));
    });
  }

  function saveName() {
    const next = name.trim();
    if (!next) return setName(savedName);
    if (next === savedName) return;
    startTransition(async () => {
      const res = await updateProfile({ name: next }).catch(() => ({ ok: false as const, error: "network" }));
      if (!res.ok) {
        setName(savedName);
        toast.error(t("saveError"));
        return;
      }
      setSavedName(next);
      saved();
    });
  }

  function saveTime(key: "morningRoutineTime" | "eveningRoutineTime", value: string) {
    if (!/^\d{2}:\d{2}$/.test(value) || value === settings[key]) return;
    save({ [key]: value });
  }

  const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
  const reviewDays = [...DAYS.slice(settings.weekStartsOn), ...DAYS.slice(0, settings.weekStartsOn)];

  return (
    <div className="space-y-6">
      <Section id="profile" title={t("profile.title")} description={t("profile.description")}>
        <Row label={t("profile.name")} htmlFor="name">
          <Input
            id="name"
            value={name}
            maxLength={120}
            autoComplete="name"
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                setName(savedName);
                e.currentTarget.blur();
              }
            }}
            className="h-10 w-full sm:w-72"
          />
        </Row>
        <Row label={t("profile.email")} htmlFor="email" hint={t("profile.emailHint")}>
          <Input id="email" value={user.email} readOnly className="h-10 w-full text-muted-foreground sm:w-72" />
        </Row>
        <PasswordForm />
      </Section>

      <Section id="planning" title={t("planning.title")} description={t("planning.description")}>
        <Row label={t("planning.timezone")} htmlFor="timezone">
          <div className="flex flex-col items-stretch gap-1.5 sm:items-end">
            <TimezoneSelect id="timezone" value={settings.timezone} onChange={(timezone) => save({ timezone })} />
            <Button
              variant="link"
              size="sm"
              className="h-auto self-start px-0 sm:self-end"
              onClick={() => {
                const tz = browserTimezone();
                if (tz && tz !== settings.timezone) save({ timezone: tz });
              }}
            >
              <LocateFixed /> {t("planning.useCurrentTimezone")}
            </Button>
          </div>
        </Row>
        <Row label={t("planning.weekStartsOn")}>
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={0}
            value={String(settings.weekStartsOn)}
            onValueChange={(v) => v && save({ weekStartsOn: Number(v) as 0 | 1 })}
            aria-label={t("planning.weekStartsOn")}
          >
            <ToggleGroupItem value="1" className="h-10 px-4">
              {t("days.1")}
            </ToggleGroupItem>
            <ToggleGroupItem value="0" className="h-10 px-4">
              {t("days.0")}
            </ToggleGroupItem>
          </ToggleGroup>
        </Row>
        <Row label={t("planning.capacity")} htmlFor="capacity" hint={t("planning.capacityHint")}>
          <Select
            value={String(settings.dailyCapacityMin)}
            onValueChange={(v) => save({ dailyCapacityMin: Number(v) })}
          >
            <SelectTrigger id="capacity" className="h-10! w-full sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {/* Keep a non-standard stored value selectable. */}
              {(CAPACITY_OPTIONS.includes(settings.dailyCapacityMin)
                ? CAPACITY_OPTIONS
                : [...CAPACITY_OPTIONS, settings.dailyCapacityMin].sort((a, b) => a - b)
              ).map((min) => (
                <SelectItem key={min} value={String(min)}>
                  {t("planning.hours", { hours: min / 60 })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>
        <Row label={t("planning.reviewDay")} htmlFor="review-day">
          <Select
            value={String(settings.weeklyReviewDay)}
            onValueChange={(v) => save({ weeklyReviewDay: Number(v) })}
          >
            <SelectTrigger id="review-day" className="h-10! w-full sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {reviewDays.map((d) => (
                <SelectItem key={d} value={String(d)}>
                  {t(`days.${d}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>
      </Section>

      <Section id="routines" title={t("routines.title")} description={t("routines.description")}>
        <Row label={t("routines.morning")} htmlFor="morning">
          <Input
            id="morning"
            type="time"
            value={morning}
            onChange={(e) => setMorning(e.target.value)}
            onBlur={() => saveTime("morningRoutineTime", morning)}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="h-10 w-full sm:w-44"
          />
        </Row>
        <Row label={t("routines.evening")} htmlFor="evening">
          <Input
            id="evening"
            type="time"
            value={evening}
            onChange={(e) => setEvening(e.target.value)}
            onBlur={() => saveTime("eveningRoutineTime", evening)}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="h-10 w-full sm:w-44"
          />
        </Row>
      </Section>

      <MindfulSettingsCard initial={mindful} weekStartsOn={settings.weekStartsOn} />

      <MoodSettingsCard checkIn={moodCheckIn} />

      <ConnectionsSettingsCard />

      <Section id="appearance" title={t("appearance.title")} description={t("appearance.description")}>
        <Row label={t("appearance.theme")}>
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={0}
            value={mounted ? (theme ?? "system") : ""}
            onValueChange={(v) => v && setTheme(v)}
            aria-label={t("appearance.theme")}
          >
            <ToggleGroupItem value="light" className="h-10 px-3">
              <Sun /> {t("appearance.light")}
            </ToggleGroupItem>
            <ToggleGroupItem value="dark" className="h-10 px-3">
              <Moon /> {t("appearance.dark")}
            </ToggleGroupItem>
            <ToggleGroupItem value="system" className="h-10 px-3">
              <Monitor /> {t("appearance.system")}
            </ToggleGroupItem>
          </ToggleGroup>
        </Row>
      </Section>

      <NavSettingsCard />

      <PebblePhoneSettings />

      <AiSettings initial={ai} />

      <Section id="keyboard" title={t("keyboard.title")} description={t("keyboard.description")}>
        <div>
          <Button variant="outline" className="h-10" onClick={() => setHelpOpen(true)}>
            <Keyboard /> {t("keyboard.showShortcuts")}
          </Button>
        </div>
      </Section>

      <Section id="danger" tone="danger" title={t("danger.title")} description={t("danger.description")}>
        <div>
          <DeleteAccount email={user.email} />
        </div>
      </Section>
    </div>
  );
}
