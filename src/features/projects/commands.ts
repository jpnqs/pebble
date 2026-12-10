"use client";

import { FolderOpen, FolderPlus } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import type { PaletteCommand } from "@/components/shell/commands";
import { useShell } from "@/components/shell/shell-context";
import { requestNewProject } from "./lib/new-project";
import { projectOptions, useProjectOptions } from "./lib/options-store";

/** Palette commands contributed by the projects feature. */
export function useProjectsCommands(): PaletteCommand[] {
  const t = useTranslations("projects.commands");
  const router = useRouter();
  const pathname = usePathname();
  const { paletteOpen } = useShell();
  const { options } = useProjectOptions(false);

  // Load (or refresh a stale) project list when the palette opens.
  useEffect(() => {
    if (paletteOpen) void projectOptions.load();
  }, [paletteOpen]);

  return [
    {
      id: "projects-new",
      group: "create",
      label: t("new"),
      icon: FolderPlus,
      keywords: ["project", "create", "add"],
      run: () => {
        requestNewProject();
        if (pathname !== "/projects") router.push("/projects");
      },
    },
    ...options
      .filter((p) => p.status === "active")
      .map(
        (p): PaletteCommand => ({
          id: `projects-open-${p.id}`,
          group: "navigation",
          label: t("open", { name: p.name }),
          icon: FolderOpen,
          keywords: ["project", p.name],
          run: () => router.push(`/projects/${p.id}`),
        }),
      ),
  ];
}
