"use client";

import { ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** "GMT+1" style offset for a zone right now, or "" if the runtime can't tell. */
function offsetOf(timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" }).formatToParts(new Date());
    return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch {
    return "";
  }
}

function allTimezones(current: string): string[] {
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return zones.includes(current) ? zones : [current, ...zones];
}

/** Searchable timezone picker (popover + command list). */
export function TimezoneSelect({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: string;
  onChange: (timezone: string) => void;
}) {
  const t = useTranslations("settings.planning");
  const [open, setOpen] = useState(false);
  // Computed only once the list is opened: formatting ~400 offsets isn't free.
  const options = useMemo(
    () => (open ? allTimezones(value).map((tz) => ({ tz, offset: offsetOf(tz) })) : []),
    [open, value],
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="h-10 w-full justify-between font-normal sm:w-72"
        >
          <span className="truncate">{value.replaceAll("_", " ")}</span>
          <ChevronsUpDown className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0" align="start">
        <Command>
          <CommandInput placeholder={t("timezoneSearch")} />
          <CommandList>
            <CommandEmpty>{t("timezoneEmpty")}</CommandEmpty>
            {options.map(({ tz, offset }) => (
              <CommandItem
                key={tz}
                data-checked={tz === value}
                value={`${tz} ${tz.replaceAll("_", " ")} ${offset}`}
                onSelect={() => {
                  setOpen(false);
                  if (tz !== value) onChange(tz);
                }}
              >
                <span className="truncate">{tz.replaceAll("_", " ")}</span>
                <span className="ml-auto text-xs text-muted-foreground">{offset}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
