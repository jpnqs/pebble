import { CHECK_PATH, PEBBLE_PATH } from "@/components/brand-paths";

/** Brand mark for generated PNG icons (ImageResponse). Mirrors `components/brand.tsx`. */
export const SAGE = "#367858";
export const CREAM = "#fdfcf9";

/**
 * A sage tile with a cream pebble and a sage check: reads on any home screen, light or dark.
 *
 * @param size   output size in px
 * @param bleed  full-bleed square (maskable / Apple touch icons, which the OS masks itself);
 *               otherwise a rounded square on a transparent background.
 * @param scale  size of the pebble relative to the icon (maskable icons shrink it into the safe zone).
 */
export function BrandIcon({ size, bleed = false, scale = 1 }: { size: number; bleed?: boolean; scale?: number }) {
  const mark = size * 0.82 * scale;
  return (
    <div
      style={{
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: SAGE,
        borderRadius: bleed ? 0 : size * (9 / 32),
      }}
    >
      <svg width={mark} height={mark} viewBox="0 0 32 32">
        <path d={PEBBLE_PATH} fill={CREAM} />
        <path d={CHECK_PATH} fill="none" stroke={SAGE} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
