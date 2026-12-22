import { posix } from "node:path";
import { getContainerArchive, putContainerArchive } from "./docker";
import { buildTar, readTar } from "./tar";

export function safeRelativePath(relativePath: string): string {
  if (
    relativePath === "" ||
    relativePath.startsWith("/") ||
    relativePath.includes("\\") ||
    relativePath.split("/").some((part) => part === "" || part === "." || part === "..")
  ) {
    throw new Error(`Invalid server file path: ${relativePath}`);
  }
  return relativePath;
}

export async function readServerFile(
  container: string,
  relativePath: string,
): Promise<string | null> {
  const path = safeRelativePath(relativePath);
  const archive = await getContainerArchive(container, `/data/${path}`);
  if (archive === null) {
    return null;
  }
  const file = readTar(archive).find((entry) => entry.data !== undefined);
  return file?.data === undefined ? null : new TextDecoder().decode(file.data);
}

export async function writeServerFile(
  container: string,
  relativePath: string,
  contents: string,
): Promise<void> {
  const path = safeRelativePath(relativePath);
  const directory = posix.dirname(path);
  const target = directory === "." ? "/data" : `/data/${directory}`;
  const name = posix.basename(path);
  await putContainerArchive(
    container,
    target,
    buildTar([{ name, data: new TextEncoder().encode(contents) }]),
  );
}

export async function waitForServerFile(
  container: string,
  relativePath: string,
  timeoutMs: number,
): Promise<void> {
  const path = safeRelativePath(relativePath);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await readServerFile(container, path)) !== null) {
      return;
    }
    await Bun.sleep(2000);
  }
  throw new Error(`Timed out waiting for ${container} ${path}`);
}

export async function copyWorldIntoContainer(
  container: string,
  zip: string,
  bytes: Uint8Array,
): Promise<void> {
  const name = safeRelativePath(`worlds/${zip}`);
  await putContainerArchive(container, "/", buildTar([{ name, data: bytes }]));
}
