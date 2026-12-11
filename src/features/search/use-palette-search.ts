"use client";

import { startTransition, useEffect, useRef, useState } from "react";
import { searchPalette, type PaletteResults } from "./actions";
import { searchPatterns } from "./lib/query";

const EMPTY: PaletteResults = { tasks: [], projects: [], people: [] };
/** Wait for a pause in typing before asking the server. */
const DEBOUNCE_MS = 300;

/**
 * Tasks, projects and people matching the palette's query, fetched once typing pauses and applied as
 * a low-priority update, so typing never waits on it. Answers to an older query are dropped.
 */
export function usePaletteSearch(query: string) {
  const [state, setState] = useState<{ query: string; results: PaletteResults }>({ query: "", results: EMPTY });
  const latest = useRef(0);
  const searchable = searchPatterns(query).length > 0;

  useEffect(() => {
    if (!searchable) return;
    const run = ++latest.current;
    const timer = setTimeout(() => {
      searchPalette(query).then(
        (results) => run === latest.current && startTransition(() => setState({ query, results })),
        () => run === latest.current && startTransition(() => setState({ query, results: EMPTY })),
      );
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, searchable]);

  return {
    // Keep showing the last results while the next ones load, so the list doesn't flicker.
    results: searchable ? state.results : EMPTY,
    loading: searchable && state.query !== query,
  };
}
