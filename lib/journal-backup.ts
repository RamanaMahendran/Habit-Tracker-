import { parseRecoveryCode } from "./journal-key";
import type { JournalSnapshot } from "./journal-storage";

const prefix = "GROVE1.";
const encoder = new TextEncoder();
export const backupLimit = 12_000_000;

function encode(bytes: Uint8Array) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 16_384)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 16_384));
  return btoa(binary);
}

function decode(value: string) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

async function backupKey(passphrase: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey(
    "raw", encoder.encode(passphrase), "PBKDF2", false, ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600_000, salt },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptBackup(snapshot: JournalSnapshot, key: string, passphrase: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = encoder.encode(JSON.stringify({ key, ...snapshot }));
  if (data.byteLength > backupLimit)
    throw Error("This journal exceeds the encrypted backup size limit.");
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv }, await backupKey(passphrase, salt), data,
  );
  return prefix + [encode(salt), encode(iv), encode(new Uint8Array(encrypted))].join(".");
}

export async function decryptBackup(content: string, passphrase: string) {
  try {
    const compact = content.trim();
    if (!compact.startsWith(prefix) || compact.length > backupLimit * 1.4)
      throw Error();
    const [saltText, ivText, payload, extra] = compact.slice(prefix.length).split(".");
    if (!payload || extra !== undefined) throw Error();
    const salt = decode(saltText), iv = decode(ivText);
    if (salt.length !== 16 || iv.length !== 12) throw Error();
    const data = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv }, await backupKey(passphrase, salt), decode(payload),
    );
    const decoded = JSON.parse(new TextDecoder().decode(data)) as JournalSnapshot & { key: string };
    if (!decoded.key || parseRecoveryCode(decoded.key) !== decoded.key ||
        !Array.isArray(decoded.events) || !Array.isArray(decoded.pending)) throw Error();
    return decoded;
  } catch {
    throw Error("Could not unlock the backup. Check the file and passphrase.");
  }
}
