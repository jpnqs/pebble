/** How backdrops and balls look in Pebble Mode (plain CSS, no images). */
import type { CSSProperties } from "react";

export const BACKDROPS: Record<string, { style?: CSSProperties; className?: string; dark?: boolean; floor: string }> = {
  soft: { className: "bg-background bg-linear-to-b from-background via-background to-accent/70", floor: "bg-foreground/5" },
  meadow: {
    style: { background: "linear-gradient(#cde7f6 0%, #eaf6ef 70%, #b5dca8 70%, #93c98a 100%)" },
    dark: false,
    floor: "bg-[#6fa864]/40",
  },
  beach: {
    style: { background: "linear-gradient(#b9e0f4 0%, #e6f4fb 62%, #8fd0e8 62%, #8fd0e8 70%, #f3dfae 70%, #e9cd8e 100%)" },
    dark: false,
    floor: "bg-[#c9a664]/40",
  },
  night: {
    style: {
      background:
        "radial-gradient(1.5px 1.5px at 12% 18%, #fff, transparent), radial-gradient(1.5px 1.5px at 38% 9%, #fff, transparent), radial-gradient(2px 2px at 64% 22%, #fff, transparent), radial-gradient(1.5px 1.5px at 82% 12%, #fff, transparent), radial-gradient(1.5px 1.5px at 90% 34%, #fff, transparent), radial-gradient(1.5px 1.5px at 24% 38%, #fff, transparent), radial-gradient(circle at 80% 18%, #f6f1d1 0 22px, transparent 23px), linear-gradient(#0d1730, #1c2b52 75%, #24365f 75%, #2c4170)",
    },
    dark: true,
    floor: "bg-black/25",
  },
};

/** A round cookie with chocolate chips. */
export function TreatLook() {
  return (
    <svg viewBox="0 0 36 36" className="size-full drop-shadow-sm">
      <circle cx="18" cy="18" r="16" fill="#e0a85c" />
      <circle cx="18" cy="18" r="16" fill="url(#treat-shade)" />
      <defs>
        <radialGradient id="treat-shade" cx="35%" cy="30%">
          <stop offset="0" stopColor="#f6cf8e" />
          <stop offset="1" stopColor="#c98a3e" />
        </radialGradient>
      </defs>
      {[
        [12, 12],
        [22, 10],
        [25, 19],
        [15, 22],
        [20, 27],
        [9, 19],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2.1" fill="#5b3419" />
      ))}
    </svg>
  );
}

export function BallLook({ kind = "tennis" }: { kind?: string }) {
  if (kind === "beachBall") {
    return (
      <span
        className="block size-full rounded-full"
        style={{
          background:
            "radial-gradient(circle at 35% 30%, rgba(255,255,255,.7), transparent 40%), conic-gradient(#f26b6b 0 60deg, #fff 0 120deg, #5aa9e6 0 180deg, #fff 0 240deg, #f7c948 0 300deg, #fff 0)",
          boxShadow: "inset -4px -6px 10px rgba(0,0,0,.18)",
        }}
      />
    );
  }
  if (kind === "starBall") {
    return (
      <span
        className="flex size-full items-center justify-center rounded-full"
        style={{ background: "radial-gradient(circle at 35% 30%, #fff4b8, #f4c542 55%, #d99a1e)", boxShadow: "inset -4px -6px 10px rgba(0,0,0,.18)" }}
      >
        <svg viewBox="0 0 24 24" className="size-[60%] fill-white/90">
          <path d="M12 2l2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 17l-6.1 3.4 1.5-6.8L2.2 9l6.9-.7z" />
        </svg>
      </span>
    );
  }
  return (
    <span
      className="block size-full overflow-hidden rounded-full"
      style={{ background: "radial-gradient(circle at 35% 30%, #f5ffa6, #cde33c 55%, #9fb51f)", boxShadow: "inset -4px -6px 10px rgba(0,0,0,.15)" }}
    >
      <svg viewBox="0 0 40 40" className="size-full" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round">
        <path d="M6 8c8 6 8 18 0 24M34 8c-8 6-8 18 0 24" />
      </svg>
    </span>
  );
}
