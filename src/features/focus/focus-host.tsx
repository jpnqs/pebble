"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { focusScreen, readSession, useFocusScreen } from "./store";

const FocusScreen = dynamic(() => import("./focus-screen"), { ssr: false, loading: () => null });

/**
 * Mounted once in the shell; loads the focus screen when it opens (`Shift+F`, palette, task detail).
 * A session still running after a reload opens it again.
 */
export function FocusHost() {
  const { open } = useFocusScreen();
  useEffect(() => {
    if (readSession()) focusScreen.open();
  }, []);
  return open ? <FocusScreen /> : null;
}
