/**
 * The app was called Taskify; browser storage keys moved from `taskify:` to `pebble:`. This runs as an
 * inline script before anything reads them (see `app/layout.tsx`), copies old values over once and
 * removes the old keys. Safe to delete once old installs have had time to open the app.
 */
export const STORAGE_MIGRATION = `try{for(const s of[localStorage,sessionStorage]){for(const k of Object.keys(s)){if(k.startsWith("taskify:")){const n="pebble:"+k.slice(8);if(s.getItem(n)===null)s.setItem(n,s.getItem(k));s.removeItem(k)}}}}catch{}`;
