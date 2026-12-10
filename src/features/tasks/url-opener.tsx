"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { taskDetail } from "./use-task-detail";

/**
 * Opens the detail panel for `?task=<id>` (used by quick add's "Open" and shareable links),
 * then removes the parameter so reloads and back/forward don't reopen it.
 */
export function TaskUrlOpener() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const id = params.get("task");

  useEffect(() => {
    if (!id) return;
    taskDetail.open(id);
    const rest = new URLSearchParams(params);
    rest.delete("task");
    const qs = rest.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [id, params, pathname, router]);

  return null;
}
