"use client";

import { useLayoutEffect, useState, type ComponentProps, type RefObject } from "react";
import { cn } from "@/lib/utils";
import type { Token } from "./parse";
import { TOKEN_BG, TOKEN_RING } from "./token-styles";

type Props = Omit<ComponentProps<"input">, "value" | "ref"> & {
  value: string;
  tokens: Token[];
  inputRef: RefObject<HTMLInputElement | null>;
};

/**
 * Single-line input with live token highlighting. The overlay technique: a transparent-text copy of
 * the value sits behind a transparent input, with tokens wrapped in soft coloured marks. Both share
 * font metrics and padding; the overlay follows the input's horizontal scroll.
 */
export function HighlightInput({ value, tokens, inputRef, className, onScroll, onSelect, ...props }: Props) {
  const [scrollLeft, setScrollLeft] = useState(0);

  const sync = () => setScrollLeft(inputRef.current?.scrollLeft ?? 0);
  // Caret moves (typing, arrows, autocomplete) can scroll the input without a scroll event.
  useLayoutEffect(() => {
    const id = requestAnimationFrame(() => setScrollLeft(inputRef.current?.scrollLeft ?? 0));
    return () => cancelAnimationFrame(id);
  }, [value, inputRef]);

  const segments: React.ReactNode[] = [];
  let pos = 0;
  for (const t of tokens) {
    if (t.start < pos) continue;
    if (t.start > pos) segments.push(value.slice(pos, t.start));
    segments.push(
      <mark key={t.start} className={cn("rounded-[4px] text-transparent ring-2", TOKEN_BG[t.kind], TOKEN_RING[t.kind])}>
        {value.slice(t.start, t.end)}
      </mark>,
    );
    pos = t.end;
  }
  segments.push(value.slice(pos));

  const shared = "px-4 py-3.5 text-base leading-6 font-normal tracking-normal";

  return (
    <div className="relative min-w-0 flex-1">
      <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden whitespace-pre text-transparent", shared)}>
        <div style={{ transform: `translateX(${-scrollLeft}px)` }}>{segments}</div>
      </div>
      <input
        ref={inputRef}
        value={value}
        spellCheck={false}
        autoComplete="off"
        className={cn(
          "relative w-full bg-transparent text-foreground caret-primary outline-none placeholder:text-muted-foreground/70",
          shared,
          className,
        )}
        {...props}
        onScroll={(e) => {
          sync();
          onScroll?.(e);
        }}
        onSelect={(e) => {
          sync();
          onSelect?.(e);
        }}
      />
    </div>
  );
}
