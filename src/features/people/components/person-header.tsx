"use client";

import { ArrowLeft, MoreHorizontal, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { deletePerson, restorePerson, updatePerson, type PersonPatch } from "../actions";
import { refreshPeople } from "../store";
import { PersonAvatar } from "./person-avatar";

type HeaderPerson = { id: string; name: string; team: string | null; isTeam: boolean };

/** Editable name, team and "is a team" toggle. Saves on blur / Enter; delete with an undo toast. */
export function PersonHeader({ person }: { person: HeaderPerson }) {
  const t = useTranslations("people.person");
  const tw = useTranslations("people.waiting");
  const router = useRouter();
  const [name, setName] = useState(person.name);
  const [team, setTeam] = useState(person.team ?? "");
  const [isTeam, setIsTeam] = useState(person.isTeam);

  async function save(patch: PersonPatch, revert: () => void) {
    const res = await updatePerson(person.id, patch);
    if (!res.ok) {
      revert();
      toast.error(tw("error"));
      return;
    }
    if ("name" in patch) void refreshPeople();
  }

  function saveName() {
    const next = name.trim();
    if (!next) return setName(person.name);
    if (next !== person.name) void save({ name: next }, () => setName(person.name));
  }

  function saveTeam() {
    const next = team.trim();
    if (next !== (person.team ?? "")) void save({ team: next || null }, () => setTeam(person.team ?? ""));
  }

  async function remove() {
    const res = await deletePerson(person.id);
    if (!res.ok) return void toast.error(tw("error"));
    void refreshPeople();
    router.push("/people");
    const deleted = res.data;
    toast(t("deleted", { name: person.name }), {
      action: {
        label: tw("undo"),
        onClick: async () => {
          const back = await restorePerson(deleted);
          if (!back.ok) return void toast.error(tw("error"));
          void refreshPeople();
          router.push(`/people/${person.id}`);
        },
      },
    });
  }

  const enterBlurs = (e: React.KeyboardEvent<HTMLInputElement>, reset: () => void) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      e.preventDefault();
      reset();
      requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
    }
  };

  return (
    <header className="mb-8 space-y-4">
      <Link
        href="/people"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> {t("back")}
      </Link>
      <div className="flex items-start gap-4">
        <PersonAvatar name={name || person.name} isTeam={isTeam} size="lg" />
        <div className="min-w-0 flex-1 space-y-1">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            onKeyDown={(e) => enterBlurs(e, () => setName(person.name))}
            aria-label={t("name")}
            className="w-full rounded-lg bg-transparent text-2xl font-semibold tracking-tight outline-none focus-visible:bg-muted/40 md:text-3xl"
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {!isTeam && (
              <input
                value={team}
                onChange={(e) => setTeam(e.target.value)}
                onBlur={saveTeam}
                onKeyDown={(e) => enterBlurs(e, () => setTeam(person.team ?? ""))}
                placeholder={t("teamPlaceholder")}
                aria-label={t("team")}
                className="min-w-0 rounded-lg bg-transparent text-muted-foreground outline-none placeholder:text-muted-foreground/60 focus-visible:bg-muted/40"
              />
            )}
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Switch
                checked={isTeam}
                size="sm"
                onCheckedChange={(v) => {
                  setIsTeam(v);
                  void save({ isTeam: v }, () => setIsTeam(!v));
                }}
              />
              {t("isTeam")}
            </label>
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t("more")}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem variant="destructive" onSelect={() => void remove()}>
              <Trash2 /> {t("delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
