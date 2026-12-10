"use client";

import { FolderX, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import type { ProjectOption } from "../lib/types";
import { ColorDot } from "./color-dot";

/**
 * Searchable project list (cmdk): pick, clear or create. Arrow keys + Enter, typing filters.
 * Done projects are hidden unless currently selected.
 */
export function ProjectPicker({
  options,
  currentId,
  onPick,
  onClear,
  onCreate,
}: {
  options: ProjectOption[];
  currentId: string | null;
  onPick: (option: ProjectOption) => void;
  onClear: () => void;
  onCreate: (name: string) => void;
}) {
  const t = useTranslations("projects.field");
  const [query, setQuery] = useState("");
  const visible = options.filter((o) => o.status !== "done" || o.id === currentId);
  const trimmed = query.trim();
  const exact = options.some((o) => o.name.toLowerCase() === trimmed.toLowerCase());

  return (
    <Command loop className="rounded-xl">
      <CommandInput value={query} onValueChange={setQuery} placeholder={t("search")} autoFocus />
      <CommandList>
        <CommandEmpty>{t("empty")}</CommandEmpty>
        {visible.length > 0 && (
          <CommandGroup>
            {visible.map((o) => (
              <CommandItem
                key={o.id}
                value={`${o.name} ${o.id}`}
                data-checked={o.id === currentId}
                onSelect={() => onPick(o)}
              >
                <ColorDot color={o.color} />
                <span className="truncate">{o.name}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {(trimmed && !exact) || currentId ? <CommandSeparator /> : null}
        <CommandGroup>
          {trimmed && !exact && (
            <CommandItem value={`__create ${trimmed}`} onSelect={() => onCreate(trimmed)} forceMount>
              <Plus />
              <span className="truncate">{t("create", { name: trimmed })}</span>
            </CommandItem>
          )}
          {currentId && (
            <CommandItem value="__clear" onSelect={onClear} keywords={[t("none")]}>
              <FolderX />
              {t("clear")}
            </CommandItem>
          )}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}
