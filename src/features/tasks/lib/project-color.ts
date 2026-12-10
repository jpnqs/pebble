/**
 * Project colors are stored as names ("sage", "clay", …). Unknown values that look like CSS colors
 * are used as-is so the projects feature can introduce its own palette later.
 */
const PALETTE: Record<string, string> = {
  sage: "oklch(0.62 0.08 160)",
  moss: "oklch(0.6 0.09 130)",
  teal: "oklch(0.62 0.07 195)",
  sky: "oklch(0.64 0.08 235)",
  slate: "oklch(0.58 0.03 250)",
  lavender: "oklch(0.64 0.08 295)",
  rose: "oklch(0.65 0.1 10)",
  clay: "oklch(0.62 0.1 40)",
  sand: "oklch(0.72 0.08 75)",
  amber: "oklch(0.72 0.11 70)",
};

export function projectColor(color: string | null | undefined) {
  if (!color) return PALETTE.sage!;
  if (PALETTE[color]) return PALETTE[color]!;
  if (/^(#|oklch\(|rgb|hsl|var\()/.test(color)) return color;
  return PALETTE.sage!;
}
