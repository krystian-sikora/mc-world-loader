import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { publishedHostPorts } from "./docker";
import { allocateServerName, initialUsedNames } from "./names";
import { listZips, uploadDir } from "./storage";

export type WorldRecord = {
  id: string;
  zip: string;
  serverName: string;
  directPort?: number;
};

type RegistryState = {
  worlds: WorldRecord[];
};

let queue: Promise<unknown> = Promise.resolve();

function serialized<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function registryPath(): string {
  return join(dirname(uploadDir()), "state", "worlds.json");
}

async function loadState(): Promise<RegistryState> {
  try {
    const text = await readFile(registryPath(), "utf8");
    const parsed = JSON.parse(text) as Partial<RegistryState>;
    return { worlds: Array.isArray(parsed.worlds) ? parsed.worlds : [] };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { worlds: [] };
    }
    throw error;
  }
}

async function saveState(state: RegistryState): Promise<void> {
  const path = registryPath();
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`);
  await rename(temporary, path);
}

async function syncWorlds(): Promise<WorldRecord[]> {
  const zips = await listZips();
  const state = await loadState();
  const known = new Map(state.worlds.map((world) => [world.zip, world]));
  const used = initialUsedNames();
  for (const world of state.worlds) {
    used.add(world.serverName);
  }

  let changed = false;
  for (const zip of [...zips].sort()) {
    if (!known.has(zip)) {
      const world: WorldRecord = {
        id: randomUUID(),
        zip,
        serverName: allocateServerName(zip, used),
      };
      state.worlds.push(world);
      known.set(zip, world);
      changed = true;
    }
  }
  if (changed) {
    await saveState(state);
  }
  return zips.map((zip) => known.get(zip)).filter((world): world is WorldRecord => Boolean(world));
}

export function listWorlds(): Promise<WorldRecord[]> {
  return serialized(syncWorlds);
}

export async function worldForZip(zip: string): Promise<WorldRecord> {
  const worlds = await serialized(syncWorlds);
  const world = worlds.find((item) => item.zip === zip);
  if (!world) {
    throw new Error("Unknown zip");
  }
  return world;
}

export async function allocateDirectPort(
  zip: string,
  start: number,
  count: number,
): Promise<WorldRecord> {
  const published = await publishedHostPorts();
  return serialized(async () => {
    const worlds = await syncWorlds();
    if (!worlds.some((item) => item.zip === zip)) {
      throw new Error("Unknown zip");
    }
    const state = await loadState();
    const world = state.worlds.find((item) => item.zip === zip);
    if (!world) {
      throw new Error("Unknown zip");
    }
    if (world.directPort !== undefined) {
      return world;
    }

    const used = new Set<number>();
    for (const item of state.worlds) {
      if (item.directPort !== undefined) {
        used.add(item.directPort);
      }
    }
    for (const port of published) {
      used.add(port);
    }
    for (let offset = 0; offset < count; offset += 1) {
      const port = start + offset;
      if (!used.has(port)) {
        world.directPort = port;
        await saveState(state);
        return world;
      }
    }
    throw new Error(`No free direct-connect port in range ${start}-${start + count - 1}`);
  });
}
