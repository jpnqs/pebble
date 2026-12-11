/**
 * Symmetric encryption for small secrets stored in the database (users' own API keys).
 * AES-256-GCM with a key derived from the app secret via HKDF; format `v1.<iv>.<tag>.<ciphertext>` (base64url).
 * Rotating the app secret makes stored secrets unreadable: users then re-enter them.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

function deriveKey(appSecret: string) {
  return Buffer.from(hkdfSync("sha256", appSecret, "taskify", "user-secret-v1", 32));
}

export function sealSecret(plain: string, appSecret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(appSecret), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv, cipher.getAuthTag(), data].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

/** Returns null when the value is malformed or was sealed with another app secret. */
export function openSecret(sealed: string, appSecret: string): string | null {
  const [version, iv, tag, data] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || data === undefined) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", deriveKey(appSecret), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
