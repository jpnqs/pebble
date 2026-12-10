/** Only allow same-origin relative redirect targets (blocks `//evil.com` and absolute URLs). */
export function safeNext(next: string | null | undefined, fallback = "/today") {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
