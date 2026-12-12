"use client";

import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Row, Section } from "@/features/settings/section";
import { motionAvailable, setShakeEnabled, useShakeEnabled } from "./motion";
import { BUDDY_SIZES, setBuddySize, useBuddySize, type BuddySize } from "./store";

/** Phone-only settings for Pebble (size, shaking), kept on this device. Hidden on desktop. */
export function PebblePhoneSettings() {
  const t = useTranslations("buddy.settings");
  const size = useBuddySize();
  const shake = useShakeEnabled();
  const canShake = useSyncExternalStore(
    () => () => {},
    motionAvailable,
    () => false,
  );

  return (
    <div className="md:hidden">
      <Section id="pebble" title={t("title")} description={t("description")}>
        <Row label={t("size")}>
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={0}
            value={size}
            onValueChange={(v) => v && setBuddySize(v as BuddySize)}
            aria-label={t("size")}
          >
            {BUDDY_SIZES.map((s) => (
              <ToggleGroupItem key={s} value={s} className="h-10 px-3">
                {t(`sizes.${s}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Row>
        {canShake && (
          <Row label={t("shake")} htmlFor="pebble-shake">
            <div className="flex items-center gap-3">
              <Switch
                id="pebble-shake"
                checked={shake}
                onCheckedChange={async (on) => {
                  const ok = await setShakeEnabled(on);
                  if (on && !ok) toast(t("shakeDenied"));
                }}
              />
              <span className="text-sm text-muted-foreground">{t("shakeHint")}</span>
            </div>
          </Row>
        )}
      </Section>
    </div>
  );
}
