import { mkdir, readdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

export function uploadDir(): string {
  return process.env.UPLOAD_DIR ?? "./data/worlds";
}

const DEFAULT_MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;

export function maxUploadBytes(): number {
  const raw = process.env.MAX_UPLOAD_BYTES;
  if (raw === undefined || raw === "") {
    return DEFAULT_MAX_UPLOAD_BYTES;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_MAX_UPLOAD_BYTES;
  }
  return parsed;
}

export function sanitizeZipName(original: string): string {
  const base = basename(original).replace(/[^a-zA-Z0-9._-]/g, "_");
  const withZip = base.toLowerCase().endsWith(".zip") ? base : `${base}.zip`;
  const cleaned = withZip.replace(/^\.+/, "");
  return cleaned === "" || cleaned === ".zip" ? "world.zip" : cleaned;
}

export function isZipMagic(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

export async function ensureUploadDir(): Promise<void> {
  await mkdir(uploadDir(), { recursive: true });
}

export async function saveZip(originalName: string, bytes: Uint8Array): Promise<string> {
  await ensureUploadDir();
  const filename = `${Date.now()}-${sanitizeZipName(originalName)}`;
  await writeFile(join(uploadDir(), filename), bytes);
  return filename;
}

export async function listZips(): Promise<string[]> {
  await ensureUploadDir();
  const names = await readdir(uploadDir());
  return names
    .filter((name) => name.toLowerCase().endsWith(".zip"))
    .sort()
    .reverse();
}
