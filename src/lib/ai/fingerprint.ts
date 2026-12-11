/**
 * Short fingerprint of notes (FNV-1a over the trimmed text), saved with a summary so a
 * page can tell when the notes have changed since. Not for security: only equality matters.
 */
export function notesFingerprint(notes: string) {
  let hash = 0x811c9dc5;
  const text = notes.trim();
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length.toString(36)}-${(hash >>> 0).toString(36)}`;
}
