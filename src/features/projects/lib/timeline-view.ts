"use client";

/**
 * Timeline zoom (days … years or fit, kept on this device) and the page-bound offer the palette reads
 * ("Show timeline", "Add phase", "Fit timeline to the window", …): registered only while a project page is on screen.
 */
import { useCallback, useSyncExternalStore } from "react";
import { createStore, useStore } from "@/features/tasks/lib/create-store";
import { ZOOMS, type Zoom } from "./timeline";

const KEY = "pebble.timeline-zoom";
const listeners = new Set<() => void>();

function read(): Zoom {
  try {
    return ZOOMS.find((z) => z === localStorage.getItem(KEY)) ?? "weeks";
  } catch {
    return "weeks";
  }
}

export function useTimelineZoom() {
  const zoom = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      window.addEventListener("storage", l);
      return () => {
        listeners.delete(l);
        window.removeEventListener("storage", l);
      };
    },
    read,
    () => "weeks" as Zoom,
  );
  const setZoom = useCallback((next: Zoom) => {
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Storage can be unavailable (private mode); the choice then lasts until reload.
    }
    listeners.forEach((l) => l());
  }, []);
  return [zoom, setZoom] as const;
}

export type TimelineRequest = "phase" | "milestone" | "fit" | "zoomIn" | "zoomOut" | "full" | "export" | "menu";

type Offer = {
  /** Switch the project page to its Timeline tab. */
  show: () => void;
  /** Is the Timeline tab open? */
  open: boolean;
  /** Asked for by the palette; the timeline picks it up (right away, or when it mounts) and clears it. */
  request: TimelineRequest | null;
};

const offerStore = createStore<Offer | null>(null);

export function useTimelineOffer() {
  return useStore(offerStore);
}

/** Registered by the project page's tabs while mounted. */
export const timelineOffer = {
  set: (offer: Offer | null) => offerStore.set(offer),
  /** Registered by the project page; keeps a pending request. */
  register(show: () => void, open: boolean) {
    offerStore.set((prev) => ({ show, open, request: prev?.request ?? null }));
  },
  /** Ask the timeline to do something; opens the tab first when needed. */
  ask(kind: TimelineRequest) {
    const offer = offerStore.get();
    if (!offer) return;
    offerStore.set({ ...offer, request: kind });
    if (!offer.open) offer.show();
  },
  take(): TimelineRequest | null {
    const offer = offerStore.get();
    if (!offer?.request) return null;
    const kind = offer.request;
    offerStore.set({ ...offer, request: null });
    return kind;
  },
  get: () => offerStore.get(),
  subscribe: offerStore.subscribe,
};
