import { Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { initials } from "../lib/people";

const SIZES = {
  xs: "size-5 text-[10px]",
  sm: "size-7 text-xs",
  md: "size-9 text-sm",
  lg: "size-14 text-lg",
} as const;

/** Soft initials avatar; teams get a rounded square with a group icon. */
export function PersonAvatar({
  name,
  isTeam = false,
  size = "sm",
  className,
}: {
  name: string;
  isTeam?: boolean;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid shrink-0 place-items-center font-medium tracking-tight select-none",
        isTeam ? "rounded-[30%] bg-secondary text-secondary-foreground" : "rounded-full bg-accent text-accent-foreground",
        SIZES[size],
        className,
      )}
    >
      {isTeam && size !== "xs" && size !== "sm" ? <Users className="size-1/2" /> : initials(name)}
    </span>
  );
}
