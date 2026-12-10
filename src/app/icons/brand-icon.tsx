/** Brand mark for generated PNG icons (ImageResponse). Mirrors `components/brand.tsx`. */
export const SAGE = "#367858";
export const CREAM = "#fdfcf9";

/**
 * @param size   output size in px
 * @param bleed  full-bleed square (maskable / Apple touch icons, which the OS masks itself);
 *               otherwise a rounded square on a transparent background.
 * @param scale  size of the check relative to the icon (maskable icons shrink it into the safe zone).
 */
export function BrandIcon({ size, bleed = false, scale = 1 }: { size: number; bleed?: boolean; scale?: number }) {
  const check = size * scale;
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
      <svg width={check} height={check} viewBox="0 0 32 32">
        <path
          d="M10 16.5l4 4 8-9"
          fill="none"
          stroke={CREAM}
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
