/**
 * How this browser can install Pebble as an app. Pure (tested):
 * - "prompt": Chrome, Edge, Samsung Internet… offered their install prompt (we kept it).
 * - "ios": iPhone/iPad (any browser): Share → Add to Home Screen.
 * - "mac": Safari 17+ on macOS: File → Add to Dock.
 * - null: already running as an installed app, or no way to install (e.g. Firefox).
 */
export type InstallWay = "prompt" | "ios" | "mac" | null;

export function installWayFor(env: {
  standalone: boolean;
  hasPrompt: boolean;
  userAgent: string;
  maxTouchPoints: number;
}): InstallWay {
  if (env.standalone) return null;
  if (env.hasPrompt) return "prompt";
  const ua = env.userAgent;
  const apple = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && env.maxTouchPoints > 1);
  if (apple) return "ios";
  const safari = /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR/.test(ua);
  const version = Number(ua.match(/Version\/(\d+)/)?.[1] ?? 0);
  if (safari && version >= 17) return "mac";
  return null;
}
