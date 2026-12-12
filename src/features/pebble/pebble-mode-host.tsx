"use client";

import dynamic from "next/dynamic";
import { usePebbleModeOpen } from "./store";

const PebbleMode = dynamic(() => import("./pebble-mode"), { ssr: false, loading: () => null });

/** Mounted once in the shell; loads Pebble Mode only when it opens (`Shift+P`, palette, help bubble). */
export function PebbleModeHost() {
  const open = usePebbleModeOpen();
  return open ? <PebbleMode /> : null;
}
