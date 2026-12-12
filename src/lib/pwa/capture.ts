/**
 * Inline script for the root layout: Chrome, Edge and Android fire `beforeinstallprompt` once, early,
 * often before the app has hydrated. Keep the event so "Install Pebble" can show the browser's own
 * prompt later (see `features/buddy/install.ts`). Plain module: a server layout inlines the string.
 */
export const INSTALL_CAPTURE = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__pwaPrompt=e;dispatchEvent(new Event("pwa-prompt"))});addEventListener("appinstalled",function(){window.__pwaPrompt=null;window.__pwaInstalled=true;dispatchEvent(new Event("pwa-prompt"))});`;
