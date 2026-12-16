"use client";

import { useTranslations } from "next-intl";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { projectColor } from "@/features/tasks/lib/project-color";
import { useMeetingOptions } from "../lib/stores";

/**
 * "Which project?" for `!decision` lines in a meeting without one: picking files the meeting under
 * that project and records the waiting decisions there.
 */
export function ProjectPickDialog({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (projectId: string) => void;
}) {
  const t = useTranslations("meetings.notes");
  const options = useMeetingOptions();

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title={t("pickProjectTitle")} description={t("pickProjectHint")}>
      <CommandInput placeholder={t("pickProjectSearch")} />
      <CommandList>
        <CommandEmpty>{t("pickProjectEmpty")}</CommandEmpty>
        <CommandGroup heading={t("pickProjectTitle")}>
          {options?.projects.map((p) => (
            <CommandItem key={p.id} value={`${p.name} ${p.id}`} onSelect={() => onPick(p.id)}>
              <span className="size-2 rounded-full" style={{ backgroundColor: projectColor(p.color) }} />
              <span className="truncate">{p.name}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
