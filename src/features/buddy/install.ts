"use client";

import { useSyncExternalStore } from "react";
import { installWayFor, type InstallWay } from "@/lib/pwa/install-way";

/** The event Chrome & co. fire when Pebble can be installed (kept by `lib/pwa/capture.ts`). */
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type PwaWindow = Window & { __pwaPrompt?: InstallPrompt | null; __pwaInstalled?: boolean };

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
let stepsOpen = false;

function currentWay(): InstallWay {
  const w = window as PwaWindow;
  return installWayFor({
    standalone:
      Boolean(w.__pwaInstalled) ||
      matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
    hasPrompt: Boolean(w.__pwaPrompt),
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("pwa-prompt", listener);
  const standalone = matchMedia("(display-mode: standalone)");
  standalone.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("pwa-prompt", listener);
    standalone.removeEventListener("change", listener);
  };
}

/** How Pebble can be installed here, or null when it can't (or already is). */
export function useInstallWay(): InstallWay {
  return useSyncExternalStore(subscribe, currentWay, () => null);
}

/** Whether the "how to install" steps are showing (iPhone, iPad, Safari on Mac). */
export function useInstallSteps() {
  return useSyncExternalStore(subscribe, () => stepsOpen, () => false);
}

export function setInstallSteps(open: boolean) {
  stepsOpen = open;
  emit();
}

/**
 * Installs Pebble: the browser's own prompt where there is one, otherwise the steps for this device.
 * Resolves to "installed" when the user accepted the browser's prompt.
 */
export async function installPebble(): Promise<"installed" | "dismissed" | "steps"> {
  const w = window as PwaWindow;
  const prompt = w.__pwaPrompt;
  if (!prompt) {
    setInstallSteps(true);
    return "steps";
  }
  // A prompt can only be shown once.
  w.__pwaPrompt = null;
  emit();
  await prompt.prompt();
  const { outcome } = await prompt.userChoice;
  return outcome === "accepted" ? "installed" : "dismissed";
}
