import { ImageResponse } from "next/og";
import { BrandIcon } from "../brand-icon";

/** PNG icons referenced by the web manifest. Rendered at build time. */
const ICONS = {
  "icon-192.png": { size: 192, bleed: false, scale: 1 },
  "icon-512.png": { size: 512, bleed: false, scale: 1 },
  "maskable-512.png": { size: 512, bleed: true, scale: 0.8 },
} as const;

type IconName = keyof typeof ICONS;

export function generateStaticParams() {
  return Object.keys(ICONS).map((icon) => ({ icon }));
}

export async function GET(_req: Request, { params }: RouteContext<"/icons/[icon]">) {
  const { icon } = await params;
  const spec = ICONS[icon as IconName];
  if (!spec) return new Response("Not found", { status: 404 });
  return new ImageResponse(<BrandIcon size={spec.size} bleed={spec.bleed} scale={spec.scale} />, {
    width: spec.size,
    height: spec.size,
  });
}
