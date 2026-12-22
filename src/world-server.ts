import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  containerLogs,
  createContainer,
  inspectContainer,
  isOwnedLoaderContainer,
  LOADER_LABEL,
  removeContainer,
  startContainer,
  stopContainer,
} from "./docker";
import { containerName, volumeName } from "./names";
import {
  loadPlugins,
  type DeploymentChanges,
  type LoaderPlugin,
  type ServerOps,
  type WorldRef,
} from "./plugins";
import { allocateDirectPort, listWorlds, worldForZip, type WorldRecord } from "./registry";
import {
  copyWorldIntoContainer,
  readServerFile,
  waitForServerFile,
  writeServerFile,
} from "./server-files";
import { uploadDir } from "./storage";

const SPEC_LABEL = "mc-world-loader.spec";

export type WorldStatus = {
  zip: string;
  id: string;
  serverName: string;
  container: string;
  state: string;
  directPort?: number;
  address?: string;
  job?: JobState;
};

export type JobState = {
  zip: string;
  action?: "run" | "stop";
  message?: string;
  error?: string;
};

const jobs = new Map<string, JobState>();
const locks = new Set<string>();

function numberSetting(name: string, fallback: number): number {
  const raw = process.env[name];
  const parsed = raw === undefined || raw === "" ? Number.NaN : Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function settings() {
  return {
    image:
      process.env.MINECRAFT_IMAGE ??
      "itzg/minecraft-server@sha256:70ebeefec1a75836d28fba4fa16cd0724f2eb88178efa7a1ab49aa6578fd4441",
    version: process.env.MC_VERSION ?? "26.3",
    memory: process.env.MC_MEMORY ?? "1280M",
    portStart: numberSetting("MC_PORT_START", 25565),
    portCount: numberSetting("MC_PORT_COUNT", 100),
    advertiseHost: process.env.MC_ADVERTISE_HOST ?? "localhost",
  };
}

export function currentJob(zip: string): JobState | undefined {
  return jobs.get(zip);
}

function worldRef(world: WorldRecord): WorldRef {
  return {
    id: world.id,
    zip: world.zip,
    serverName: world.serverName,
    containerName: containerName(world.serverName),
    directPort: world.directPort,
  };
}

type DeploymentPlan = {
  changes: DeploymentChanges;
  direct: boolean;
  world: WorldRecord;
};

function mergeChanges(target: DeploymentChanges, next: DeploymentChanges): DeploymentChanges {
  return {
    env: { ...target.env, ...next.env },
    labels: { ...target.labels, ...next.labels },
    network: next.network ?? target.network,
    publishHostPort:
      target.publishHostPort === false || next.publishHostPort === false
        ? false
        : next.publishHostPort,
  };
}

async function planDeployment(
  world: WorldRecord,
  plugins: LoaderPlugin[],
): Promise<DeploymentPlan> {
  let changes: DeploymentChanges = {};
  for (const plugin of plugins) {
    changes = mergeChanges(changes, await plugin.configure(worldRef(world)));
  }
  const direct = changes.publishHostPort !== false;
  const cfg = settings();
  const planned = direct
    ? await allocateDirectPort(world.zip, cfg.portStart, cfg.portCount)
    : world;
  return { changes, direct, world: planned };
}

function containerSpec(plan: DeploymentPlan) {
  const cfg = settings();
  const world = plan.world;
  const env: Record<string, string> = {
    EULA: "TRUE",
    TYPE: "PAPER",
    VERSION: cfg.version,
    ONLINE_MODE: "true",
    MEMORY: cfg.memory,
    WORLD: `/worlds/${world.zip}`,
    ...plan.changes.env,
  };
  const labels: Record<string, string> = {
    ...plan.changes.labels,
    [LOADER_LABEL]: "1",
    "mc-world-loader.id": world.id,
    "mc-world-loader.zip": world.zip,
    "mc-world-loader.name": world.serverName,
  };
  const mounts = [{ source: volumeName(world.id), target: "/data" }];
  const portBindings =
    plan.direct && world.directPort !== undefined
      ? { "25565/tcp": [{ HostIp: "0.0.0.0", HostPort: String(world.directPort) }] }
      : undefined;
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        image: cfg.image,
        env,
        labels,
        mounts,
        network: plan.changes.network ?? null,
        portBindings: portBindings ?? null,
        alias: world.serverName,
      }),
    )
    .digest("hex");
  labels[SPEC_LABEL] = fingerprint;
  return {
    name: containerName(world.serverName),
    image: cfg.image,
    env: Object.entries(env).map(([key, value]) => `${key}=${value}`),
    labels,
    mounts,
    network: plan.changes.network,
    alias: world.serverName,
    portBindings,
  };
}

async function reconcileContainer(spec: ReturnType<typeof containerSpec>): Promise<boolean> {
  const existing = await inspectContainer(spec.name);
  if (existing && !isOwnedLoaderContainer(existing)) {
    throw new Error(`Container ${spec.name} exists and is not managed by this app`);
  }
  if (existing && existing.Labels[SPEC_LABEL] === spec.labels[SPEC_LABEL]) {
    return false;
  }
  if (existing) {
    if (existing.State === "running") {
      await stopContainer(spec.name);
    }
    await removeContainer(spec.name);
  }
  await createContainer(spec);
  return true;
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

export async function waitUntilReady(name: string): Promise<void> {
  await waitFor(`${name} ready`, 8 * 60 * 1000, async () => {
    const info = await inspectContainer(name);
    if (!info || info.State !== "running") {
      return false;
    }
    return (await containerLogs(name)).includes("Done (");
  });
}

function serverOps(world: WorldRecord): ServerOps {
  const name = containerName(world.serverName);
  return {
    readFile: (relativePath) => readServerFile(name, relativePath),
    writeFile: (relativePath, contents) => writeServerFile(name, relativePath, contents),
    waitForFile: (relativePath, timeoutMs) => waitForServerFile(name, relativePath, timeoutMs),
    start: () => startContainer(name),
    stop: () => stopContainer(name),
    waitUntilReady: () => waitUntilReady(name),
  };
}

async function withWorldLock(
  world: WorldRecord,
  action: "run" | "stop",
  work: () => Promise<void>,
): Promise<void> {
  if (locks.has(world.id)) {
    throw new Error(`Another action is already running for ${world.serverName}`);
  }
  locks.add(world.id);
  jobs.set(world.zip, { zip: world.zip, action, message: `${action} ${world.zip}` });
  try {
    await work();
    jobs.set(world.zip, { zip: world.zip, action, message: `${action} finished` });
  } catch (error) {
    const message = error instanceof Error ? error.message : "World action failed";
    jobs.set(world.zip, { zip: world.zip, action, error: message });
    throw error;
  } finally {
    locks.delete(world.id);
  }
}

export async function runWorld(zip: string): Promise<void> {
  const found = await worldForZip(zip);
  await withWorldLock(found, "run", async () => {
    const plugins = loadPlugins();
    const plan = await planDeployment(found, plugins);
    const world = plan.world;
    const spec = containerSpec(plan);
    jobs.set(zip, { zip, action: "run", message: `Preparing ${world.serverName}` });

    const created = await reconcileContainer(spec);
    if (created) {
      try {
        const bytes = await readFile(join(uploadDir(), zip));
        await copyWorldIntoContainer(spec.name, zip, new Uint8Array(bytes));
      } catch (error) {
        await removeContainer(spec.name);
        throw error;
      }
    }

    for (const plugin of plugins) {
      if (plugin.prepare) {
        jobs.set(zip, {
          zip,
          action: "run",
          message: `Preparing ${world.serverName} with ${plugin.name}`,
        });
        await plugin.prepare(worldRef(world), serverOps(world));
      }
    }

    jobs.set(zip, { zip, action: "run", message: `Starting ${world.serverName}` });
    await startContainer(spec.name);
    await waitUntilReady(spec.name);
  });
}

export async function stopWorld(zip: string): Promise<void> {
  const world = await worldForZip(zip);
  await withWorldLock(world, "stop", async () => {
    const name = containerName(world.serverName);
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

export async function listWorldStatuses(): Promise<WorldStatus[]> {
  const worlds = await listWorlds();
  const plugins = loadPlugins();
  const cfg = settings();
  const statuses: WorldStatus[] = [];
  for (const world of worlds) {
    let direct = true;
    for (const plugin of plugins) {
      const changes = await plugin.configure(worldRef(world));
      if (changes.publishHostPort === false) {
        direct = false;
      }
    }
    const name = containerName(world.serverName);
    const info = await inspectContainer(name);
    const status: WorldStatus = {
      zip: world.zip,
      id: world.id,
      serverName: world.serverName,
      container: name,
      state: info?.State ?? "missing",
    };
    if (direct && world.directPort !== undefined) {
      status.directPort = world.directPort;
      status.address = `${cfg.advertiseHost}:${world.directPort}`;
    }
    const job = jobs.get(world.zip);
    if (job) {
      status.job = job;
    }
    statuses.push(status);
  }
  return statuses;
}
