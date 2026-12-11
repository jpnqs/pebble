"use client";

import { useEffect, useRef, useState } from "react";
import { searchPalette, type PaletteResults } from "./actions";
import { searchPatterns } from "./lib/query";

const EMPTY: PaletteResults = { tasks: [], projects: [], people: [] };
const DEBOUNCE_MS = 160;

/**
 * Tasks, projects and people matching the palette's query, fetched after a short pause in typing.
 * Answers that arrive after a newer query was typed are dropped.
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
        (results) => run === latest.current && setState({ query, results }),
        () => run === latest.current && setState({ query, results: EMPTY }),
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
