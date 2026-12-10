"use client";

import { format, parseISO } from "date-fns";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import type { ISODate } from "@/lib/dates";
import { bumpFollowUp, FOLLOW_UP_CHOICES } from "../lib/waiting";

/** Quick "next nudge in…" choices plus a calendar. Put inside a PopoverContent. */
export function FollowUpPicker({
  today,
  weekStartsOn = 1,
  value,
  heading,
  onPick,
}: {
  today: ISODate;
  weekStartsOn?: number;
  value: ISODate | null;
  heading?: string;
  onPick: (date: ISODate | null) => void;
}) {
  const t = useTranslations("people.waiting");
  return (
    <div className="space-y-2">
      {heading && <p className="px-1 text-xs font-medium text-muted-foreground">{heading}</p>}
      <div className="grid grid-cols-2 gap-1">
        {FOLLOW_UP_CHOICES.map((days) => (
          <Button
            key={days}
            variant="ghost"
            size="sm"
            className="justify-start font-normal"
            onClick={() => onPick(bumpFollowUp(today, days))}
          >
            {t("inDays", { days })}
          </Button>
        ))}
      </div>
      <Calendar
        mode="single"
        selected={value ? parseISO(value) : undefined}
        defaultMonth={parseISO(value ?? today)}
        weekStartsOn={weekStartsOn as 0 | 1 | 2 | 3 | 4 | 5 | 6}
        disabled={{ before: parseISO(today) }}
        onSelect={(d) => d && onPick(format(d, "yyyy-MM-dd"))}
        className="p-0"
      />
      {value && (
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start font-normal text-muted-foreground"
          onClick={() => onPick(null)}
        >
          <X /> {t("clear")}
        </Button>
      )}
    </div>
  );
}
