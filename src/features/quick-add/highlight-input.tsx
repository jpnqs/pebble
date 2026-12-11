"use client";

import { useLayoutEffect, useState, type ComponentProps, type RefObject } from "react";
import { cn } from "@/lib/utils";
import type { Token } from "./parse";
import { TOKEN_BG, TOKEN_RING } from "./token-styles";

type Props = Omit<ComponentProps<"textarea">, "value" | "ref" | "rows"> & {
  value: string;
  tokens: Token[];
  inputRef: RefObject<HTMLTextAreaElement | null>;
};

/**
 * Auto-growing, wrapping text field with live token highlighting. The overlay technique: a
 * transparent-text copy of the value sits behind a transparent textarea, with tokens wrapped in soft
 * coloured marks. Both share font metrics, padding and wrapping; the overlay follows the vertical
 * scroll once the text is taller than the field's max height.
 */
export function HighlightInput({ value, tokens, inputRef, className, onScroll, ...props }: Props) {
  const [scrollTop, setScrollTop] = useState(0);

  // Grow with the text (up to the CSS max height), and keep the overlay aligned.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
    setScrollTop(el.scrollTop);
  }, [value, inputRef]);

  const segments: React.ReactNode[] = [];
  let pos = 0;
  for (const t of tokens) {
    if (t.start < pos) continue;
    if (t.start > pos) segments.push(value.slice(pos, t.start));
    segments.push(
      <mark
        key={t.start}
        className={cn("rounded-[4px] text-transparent ring-2 [box-decoration-break:clone]", TOKEN_BG[t.kind], TOKEN_RING[t.kind])}
      >
        {value.slice(t.start, t.end)}
      </mark>,
    );
    pos = t.end;
  }
  // A trailing newline needs a character after it to take up its line in the overlay.
  segments.push(value.slice(pos) + (value.endsWith("\n") ? " " : ""));

  const shared = "px-4 py-3.5 text-base leading-6 font-normal tracking-normal whitespace-pre-wrap break-words";

  return (
    <div className="relative min-w-0 flex-1">
      <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden text-transparent", shared)}>
        <div style={{ transform: `translateY(${-scrollTop}px)` }}>{segments}</div>
      </div>
      <textarea
        ref={inputRef}
        value={value}
        rows={1}
        spellCheck={false}
        autoComplete="off"
        className={cn(
          "relative block max-h-[min(40vh,15rem)] w-full resize-none overflow-y-auto bg-transparent text-foreground caret-primary outline-none [scrollbar-width:none] placeholder:text-muted-foreground/70",
          shared,
          className,
        )}
        {...props}
        onScroll={(e) => {
          setScrollTop(e.currentTarget.scrollTop);
          onScroll?.(e);
        }}
      />
    </div>
  );
}
