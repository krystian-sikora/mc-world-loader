import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isZipMagic, listZips, maxUploadBytes, sanitizeZipName, saveZip } from "../src/storage";

const previousMax = process.env.MAX_UPLOAD_BYTES;
let directory: string | undefined;

afterEach(async () => {
  if (previousMax === undefined) {
    delete process.env.MAX_UPLOAD_BYTES;
  } else {
    process.env.MAX_UPLOAD_BYTES = previousMax;
  }
  if (directory) {
    await rm(directory, { recursive: true, force: true });
    directory = undefined;
  }
});

test("sanitizeZipName keeps a safe zip filename", () => {
  expect(sanitizeZipName("My World!!.zip")).toBe("My_World__.zip");
  expect(sanitizeZipName("../../etc/passwd.zip")).toBe("passwd.zip");
  expect(sanitizeZipName("noext")).toBe("noext.zip");
  expect(sanitizeZipName("Archive.ZIP")).toBe("Archive.ZIP");
  expect(sanitizeZipName(".zip")).toBe("zip");
  expect(sanitizeZipName("")).toBe("zip");
});

test("isZipMagic accepts the PK header only", () => {
  expect(isZipMagic(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(true);
  expect(isZipMagic(new Uint8Array([0x50, 0x4b]))).toBe(true);
  expect(isZipMagic(new Uint8Array([0x50]))).toBe(false);
  expect(isZipMagic(new Uint8Array([0x50, 0x00]))).toBe(false);
  expect(isZipMagic(new Uint8Array())).toBe(false);
});

test("maxUploadBytes falls back unless the env value is a positive number", () => {
  const fallback = 2 * 1024 * 1024 * 1024;
  delete process.env.MAX_UPLOAD_BYTES;
  expect(maxUploadBytes()).toBe(fallback);
  process.env.MAX_UPLOAD_BYTES = "";
  expect(maxUploadBytes()).toBe(fallback);
  process.env.MAX_UPLOAD_BYTES = "0";
  expect(maxUploadBytes()).toBe(fallback);
  process.env.MAX_UPLOAD_BYTES = "-5";
  expect(maxUploadBytes()).toBe(fallback);
  process.env.MAX_UPLOAD_BYTES = "nope";
  expect(maxUploadBytes()).toBe(fallback);
  process.env.MAX_UPLOAD_BYTES = "1024";
  expect(maxUploadBytes()).toBe(1024);
});

test("saveZip writes the bytes and listZips returns zip names newest-first", async () => {
  directory = await mkdtemp(join(tmpdir(), "mc-world-loader-zips-"));
  process.env.UPLOAD_DIR = directory;
  await writeFile(join(directory, "notes.txt"), "ignore");
  await writeFile(join(directory, "a.zip"), "a");
  await writeFile(join(directory, "c.zip"), "c");
  await mkdir(join(directory, "nested"), { recursive: true });

  const saved = await saveZip("Cool.zip", new Uint8Array([0x50, 0x4b, 1, 2]));
  expect(saved).toMatch(/^\d+-Cool\.zip$/);
  expect(Array.from(await readFile(join(directory, saved)))).toEqual([0x50, 0x4b, 1, 2]);
  expect(await listZips()).toEqual(["c.zip", "a.zip", saved]);
});
