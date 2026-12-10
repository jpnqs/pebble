"use client";

import { BellRing, User, UserPlus, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { PaletteCommand } from "@/components/shell/commands";
import { requestNewPerson, usePeopleOptions } from "./store";

/** Palette commands contributed by the people feature. */
export function usePeopleCommands(): PaletteCommand[] {
  const t = useTranslations("people.commands");
  const router = useRouter();
  const { people, dueCount } = usePeopleOptions();

  return [
    {
      id: "people-new",
      group: "create",
      label: t("newPerson"),
      icon: UserPlus,
      keywords: ["person", "team", "stakeholder", "add"],
      run: () => {
        requestNewPerson();
        router.push("/people");
      },
    },
    {
      id: "people-follow-ups",
      group: "actions",
      label: dueCount > 0 ? t("followUpsDueCount", { count: dueCount }) : t("followUpsDue"),
      icon: BellRing,
      keywords: ["waiting", "follow up", "nudge"],
      run: () => router.push("/waiting"),
    },
    ...people.map(
      (p): PaletteCommand => ({
        id: `people-open-${p.id}`,
        group: "navigation",
        label: t("openPerson", { name: p.name }),
        icon: p.isTeam ? Users : User,
        keywords: ["person", ...(p.team ? [p.team] : [])],
        run: () => router.push(`/people/${p.id}`),
      }),
    ),
  ];
}
