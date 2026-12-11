"use client";

import { ExternalLink, KeyRound, Loader2, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setAiAvailable } from "@/components/ai/use-ai-available";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { AI_MODELS, type AiModelId } from "@/lib/ai/models";
import type { AiSettingsView } from "@/server/ai/config";
import { removeAiKey, saveAiKey, updateAiSettings, type AiSettingsPatch } from "./actions";
import { Row, Section } from "./section";

const CONSOLE_KEYS_URL = "https://console.anthropic.com/settings/keys";

/** "AI assistant" settings: the user's own Anthropic key and a model per feature. */
export function AiSettings({ initial }: { initial: AiSettingsView }) {
  const t = useTranslations("settings.ai");
  const ts = useTranslations("settings");
  const [settings, setSettings] = useState(initial);
  const [editing, setEditing] = useState(!initial.hasKey);
  const [key, setKey] = useState("");
  const [checking, startCheck] = useTransition();
  const [, startTransition] = useTransition();

  function submitKey(e: React.FormEvent) {
    e.preventDefault();
    const value = key.trim();
    if (!value) return;
    startCheck(async () => {
      const res = await saveAiKey(value).catch(() => ({ ok: false as const, error: "unreachable" as const }));
      if (!res.ok) {
        toast.error(res.error === "unreachable" ? t("keyUnreachable") : t("keyInvalid"));
        return;
      }
      setKey("");
      setEditing(false);
      setSettings((s) => ({ ...s, hasKey: true, keyHint: res.hint }));
      setAiAvailable(true);
      toast.success(t("toastKeySaved"));
    });
  }

  function remove() {
    startTransition(async () => {
      const res = await removeAiKey().catch(() => ({ ok: false as const }));
      if (!res.ok) return void toast.error(ts("saveError"));
      setSettings((s) => ({ ...s, hasKey: false, keyHint: null }));
      setAiAvailable(false);
      setEditing(true);
      toast(t("toastKeyRemoved"));
    });
  }

  function save(patch: AiSettingsPatch) {
    const previous = settings;
    setSettings((s) => ({ ...s, ...patch }));
    startTransition(async () => {
      const res = await updateAiSettings(patch).catch(() => ({ ok: false as const }));
      if (res.ok) toast.success(ts("saved"), { id: "settings-saved", duration: 1500 });
      else {
        setSettings(previous);
        toast.error(ts("saveError"));
      }
    });
  }

  return (
    <Section id="ai" title={t("title")} description={t("description")}>
      <Row
        label={t("key")}
        htmlFor={editing ? "ai-key" : undefined}
        hint={editing ? t("keyHint") : undefined}
      >
        {editing ? (
          <form onSubmit={submitKey} className="flex w-full flex-col gap-2 sm:w-80">
            <div className="flex gap-2">
              <Input
                id="ai-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder={t("keyPlaceholder")}
                className="h-10 min-w-0 flex-1 font-mono text-xs"
                disabled={checking}
              />
              <Button type="submit" className="h-10" disabled={checking || key.trim().length < 20}>
                {checking ? <Loader2 className="animate-spin" /> : <KeyRound />}
                {checking ? t("checking") : t("save")}
              </Button>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <a
                href={CONSOLE_KEYS_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
              >
                {t("keyLink")} <ExternalLink className="size-3" />
              </a>
              {settings.hasKey && (
                <button type="button" onClick={() => setEditing(false)} className="text-muted-foreground hover:text-foreground">
                  {t("cancel")}
                </button>
              )}
            </div>
          </form>
        ) : (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
              <Sparkles className="size-3" />
              {settings.keyHint ? t("keySaved", { hint: settings.keyHint }) : t("keySavedNoHint")}
            </span>
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              {t("replace")}
            </Button>
            <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={remove}>
              {t("remove")}
            </Button>
          </div>
        )}
      </Row>

      <Row label={t("quickAdd")} htmlFor="ai-quick-add" hint={settings.hasKey ? t("quickAddHint") : t("needsKey")}>
        <Switch
          id="ai-quick-add"
          checked={settings.hasKey && settings.quickAddEnabled}
          disabled={!settings.hasKey}
          onCheckedChange={(checked) => save({ quickAddEnabled: checked })}
        />
      </Row>

      <Row label={t("quickAddModel")} htmlFor="ai-quick-add-model">
        <ModelSelect
          id="ai-quick-add-model"
          value={settings.quickAddModel}
          disabled={!settings.hasKey}
          onChange={(quickAddModel) => save({ quickAddModel })}
        />
      </Row>

      <Row label={t("meetingsModel")} htmlFor="ai-meetings-model" hint={t("meetingsModelHint")}>
        <ModelSelect
          id="ai-meetings-model"
          value={settings.meetingsModel}
          disabled={!settings.hasKey}
          onChange={(meetingsModel) => save({ meetingsModel })}
        />
      </Row>

      <Row label={t("tasksModel")} htmlFor="ai-tasks-model" hint={t("tasksModelHint")}>
        <ModelSelect
          id="ai-tasks-model"
          value={settings.tasksModel}
          disabled={!settings.hasKey}
          onChange={(tasksModel) => save({ tasksModel })}
        />
      </Row>

      <Row label={t("projectsModel")} htmlFor="ai-projects-model" hint={t("projectsModelHint")}>
        <ModelSelect
          id="ai-projects-model"
          value={settings.projectsModel}
          disabled={!settings.hasKey}
          onChange={(projectsModel) => save({ projectsModel })}
        />
      </Row>
    </Section>
  );
}

function ModelSelect({
  id,
  value,
  disabled,
  onChange,
}: {
  id: string;
  value: AiModelId;
  disabled?: boolean;
  onChange: (model: AiModelId) => void;
}) {
  const t = useTranslations("ai");
  return (
    <Select value={value} onValueChange={(v) => onChange(v as AiModelId)} disabled={disabled}>
      <SelectTrigger id={id} className="h-10! w-full sm:w-56">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {AI_MODELS.map((model) => (
          <SelectItem key={model} value={model}>
            <span>{t(`models.${model}`)}</span>
            <span className="text-xs text-muted-foreground">{t(`modelHints.${model}`)}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
