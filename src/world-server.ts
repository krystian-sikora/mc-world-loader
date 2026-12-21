import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { join } from "node:path";
import {
  containerLogs,
  createContainer,
  inspectContainer,
  isOwnedLoaderContainer,
  listLoaderContainers,
  LOADER_LABEL,
  startContainer,
  stopContainer,
} from "./docker";
import { registerHubServer } from "./hub";
import { containerName, serverNameForZip } from "./names";
import { listZips, uploadDir } from "./storage";

function settings() {
  return {
    image:
      process.env.MINECRAFT_IMAGE ??
      "itzg/minecraft-server@sha256:70ebeefec1a75836d28fba4fa16cd0724f2eb88178efa7a1ab49aa6578fd4441",
    network: process.env.MINECRAFT_NETWORK ?? "minecraft_default",
    hostUploadDir: process.env.HOST_UPLOAD_DIR ?? "/home/kuchi/code/mc-world-loader/data/worlds",
    hostMinigamesDir: process.env.HOST_MINIGAMES_DIR ?? "/home/kuchi/game-servers/minigames",
    minigamesDir: process.env.MINIGAMES_DIR ?? "/minigames",
    secretFile: process.env.VELOCITY_SECRET_FILE ?? "/run/secrets/forwarding.secret",
    memory: process.env.MINIGAME_MEMORY ?? "1280M",
    version: process.env.MINIGAME_VERSION ?? "26.3",
  };
}

export type WorldStatus = {
  zip: string;
  serverName: string;
  container: string;
  state: string;
};

export type JobState = {
  zip?: string;
  action?: "run" | "stop";
  message?: string;
  error?: string;
};

let job: JobState = {};
let busy = false;

export function currentJob(): JobState {
  return job;
}

function rconPassword(): string {
  const password = process.env.MC_RCON_PASSWORD;
  if (!password) {
    throw new Error("MC_RCON_PASSWORD is not set");
  }
  return password;
}

function dataDir(serverName: string): string {
  return join(settings().minigamesDir, serverName, "data");
}

function hostDataDir(serverName: string): string {
  return join(settings().hostMinigamesDir, serverName, "data");
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function waitFor(
  label: string,
  timeoutMs: number,
  check: () => Promise<boolean>,
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await check()) {
      return;
    }
    await Bun.sleep(2000);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function velocityEnabled(yaml: string): boolean {
  return /velocity:\n(?:    .*\n)*?    enabled:\s*true/.test(yaml);
}

function enableVelocity(yaml: string, secret: string): string {
  const block = [
    "  velocity:",
    "    enabled: true",
    "    online-mode: false",
    `    secret: '${secret.replaceAll("'", "''")}'`,
    "",
  ].join("\n");

  if (/^  velocity:\n(?:    .*\n)*/m.test(yaml)) {
    return yaml.replace(/^  velocity:\n(?:    .*\n)*/m, block);
  }
  throw new Error("paper-global.yml is missing a velocity section");
}

async function ensureContainer(zip: string, serverName: string): Promise<void> {
  const cfg = settings();
  const name = containerName(serverName);
  const existing = await inspectContainer(name);
  if (existing) {
    if (!isOwnedLoaderContainer(existing)) {
      throw new Error(`Container ${name} exists and is not managed by this app`);
    }
    return;
  }

  await mkdir(dataDir(serverName), { recursive: true });
  await createContainer({
    name,
    image: cfg.image,
    env: [
      "EULA=TRUE",
      "TYPE=PAPER",
      `VERSION=${cfg.version}`,
      "ONLINE_MODE=false",
      "ENABLE_RCON=true",
      `RCON_PASSWORD=${rconPassword()}`,
      `MEMORY=${cfg.memory}`,
      `WORLD=/worlds/${zip}`,
    ],
    binds: [`${hostDataDir(serverName)}:/data`, `${cfg.hostUploadDir}:/worlds:ro`],
    network: cfg.network,
    alias: serverName,
    labels: {
      [LOADER_LABEL]: "1",
      "mc-world-loader.zip": zip,
      "mc-world-loader.name": serverName,
    },
  });
}

async function ensureVelocityForwarding(serverName: string): Promise<void> {
  const name = containerName(serverName);
  const configPath = join(dataDir(serverName), "config", "paper-global.yml");

  if (await exists(configPath)) {
    const current = await readFile(configPath, "utf8");
    if (velocityEnabled(current)) {
      return;
    }
  }

  await startContainer(name);
  await waitFor(`${name} paper-global.yml`, 8 * 60 * 1000, async () => exists(configPath));
  await waitFor(`${name} first boot`, 8 * 60 * 1000, async () => {
    const logs = await containerLogs(name);
    return logs.includes("Done (");
  });
  await stopContainer(name);

  const secret = (await readFile(settings().secretFile, "utf8")).trim();
  const yaml = await readFile(configPath, "utf8");
  await writeFile(configPath, enableVelocity(yaml, secret));
}

async function stopOtherLoaderWorlds(keepContainer: string): Promise<void> {
  const containers = await listLoaderContainers();
  for (const container of containers) {
    const raw = container.Names[0] ?? "";
    const name = raw.replace(/^\//, "");
    if (name !== keepContainer && container.State === "running") {
      await stopContainer(name);
    }
  }
}

async function waitUntilReady(serverName: string): Promise<void> {
  const name = containerName(serverName);
  await waitFor(`${name} ready`, 8 * 60 * 1000, async () => {
    const info = await inspectContainer(name);
    if (!info || info.State !== "running") {
      return false;
    }
    const logs = await containerLogs(name);
    return logs.includes("Done (");
  });
}

export async function listWorldStatuses(): Promise<WorldStatus[]> {
  const zips = await listZips();
  const statuses: WorldStatus[] = [];
  for (const zip of zips) {
    const serverName = serverNameForZip(zip, zips);
    const container = containerName(serverName);
    const info = await inspectContainer(container);
    statuses.push({
      zip,
      serverName,
      container,
      state: info?.State ?? "missing",
    });
  }
  return statuses;
}

async function withLock(action: "run" | "stop", zip: string, work: () => Promise<void>) {
  if (busy) {
    throw new Error("Another world action is already running");
  }
  busy = true;
  job = { zip, action, message: `${action} ${zip}` };
  try {
    await work();
    job = { zip, action, message: `${action} finished` };
  } catch (error) {
    const message = error instanceof Error ? error.message : "World action failed";
    job = { zip, action, error: message };
    throw error;
  } finally {
    busy = false;
  }
}

export async function runWorld(zip: string): Promise<void> {
  await withLock("run", zip, async () => {
    const zips = await listZips();
    if (!zips.includes(zip)) {
      throw new Error("Unknown zip");
    }
    const serverName = serverNameForZip(zip, zips);
    job = { zip, action: "run", message: `Creating ${serverName}` };
    await ensureContainer(zip, serverName);
    job = { zip, action: "run", message: `Preparing Velocity for ${serverName}` };
    await ensureVelocityForwarding(serverName);
    job = { zip, action: "run", message: `Registering ${serverName} with the hub` };
    await registerHubServer(serverName);
    job = { zip, action: "run", message: `Stopping other launcher worlds` };
    await stopOtherLoaderWorlds(containerName(serverName));
    job = { zip, action: "run", message: `Starting ${serverName}` };
    await startContainer(containerName(serverName));
    await waitUntilReady(serverName);
  });
}

export async function stopWorld(zip: string): Promise<void> {
  await withLock("stop", zip, async () => {
    const zips = await listZips();
    if (!zips.includes(zip)) {
      throw new Error("Unknown zip");
    }
    const serverName = serverNameForZip(zip, zips);
    const name = containerName(serverName);
    const info = await inspectContainer(name);
    if (!info) {
      return;
    }
    if (!isOwnedLoaderContainer(info)) {
      throw new Error(`Container ${name} is not managed by this app`);
    }
    await stopContainer(name);
  });
}

export function worldsReady(): boolean {
  return Boolean(process.env.MC_RCON_PASSWORD) && uploadDir().length > 0;
}
