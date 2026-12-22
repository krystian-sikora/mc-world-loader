import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LOADER_LABEL } from "../src/docker";
import { page } from "../src/page";
import { listWorlds } from "../src/registry";
import { volumeName } from "../src/names";
import { currentJob, listWorldStatuses, runWorld, stopWorld } from "../src/world-server";
import { createFixture, type Fixture } from "./fixture";

let fx: Fixture;

beforeAll(async () => {
  fx = await createFixture();
});

afterAll(async () => {
  await fx.cleanup();
});

beforeEach(async () => {
  await fx.reset();
});

const alpha = "100-Alpha.zip";
const beta = "200-Beta.zip";

async function saveZip(zip = alpha): Promise<void> {
  await writeFile(join(fx.uploadDir, zip), `zip-${zip}`);
}

function creates(): number {
  return fx.docker.requests.filter((request) => request.path.startsWith("/containers/create"))
    .length;
}

test("default run deploys a directly reachable server with a named volume and no hub setup", async () => {
  process.env.MC_VERSION = "1.21.4";
  process.env.MC_MEMORY = "2G";
  process.env.MC_PORT_START = "26000";
  process.env.MC_ADVERTISE_HOST = "mc.example.test";
  await saveZip();
  await runWorld(alpha);

  const create = fx.docker.requests.find((request) =>
    request.path.startsWith("/containers/create"),
  );
  const body = JSON.parse(create?.body ?? "{}") as {
    Image: string;
    Env: string[];
    Labels: Record<string, string>;
    HostConfig: {
      Mounts: Array<{ Source: string; Target: string }>;
      NetworkMode?: string;
      PortBindings: unknown;
    };
  };
  const world = (await listWorlds())[0];
  expect(body.Image).toContain("itzg/minecraft-server@sha256:70ebeef");
  expect(body.Env).toEqual([
    "EULA=TRUE",
    "TYPE=PAPER",
    "VERSION=1.21.4",
    "ONLINE_MODE=true",
    "MEMORY=2G",
    `WORLD=/worlds/${alpha}`,
  ]);
  expect(body.Labels).toMatchObject({
    [LOADER_LABEL]: "1",
    "mc-world-loader.id": world.id,
    "mc-world-loader.zip": alpha,
    "mc-world-loader.name": "alpha",
  });
  expect(body.HostConfig.Mounts).toEqual([
    { Type: "volume", Source: volumeName(world.id), Target: "/data" },
  ]);
  expect(body.HostConfig.NetworkMode).toBeUndefined();
  expect(body.HostConfig.PortBindings).toEqual({
    "25565/tcp": [{ HostIp: "0.0.0.0", HostPort: "26000" }],
  });
  expect(fx.docker.containers.get("minecraft-alpha")?.files.has(`/worlds/${alpha}`)).toBe(true);
  expect(fx.docker.containers.get("minecraft-alpha")?.state).toBe("running");
  expect(fx.docker.containers.get("mc-proxy")?.state).toBe("running");
  expect(fx.docker.requests.some((request) => request.path.includes("/restart"))).toBe(false);
  expect(currentJob(alpha)).toEqual({ zip: alpha, action: "run", message: "run finished" });
  expect(await listWorldStatuses()).toEqual([
    {
      zip: alpha,
      id: world.id,
      serverName: "alpha",
      container: "minecraft-alpha",
      state: "running",
      directPort: 26000,
      address: "mc.example.test:26000",
      job: { zip: alpha, action: "run", message: "run finished" },
    },
  ]);
});

test("a matching container is reused, while changed configuration recreates it around the same volume", async () => {
  await saveZip();
  await runWorld(alpha);
  const world = (await listWorlds())[0];
  const volume = volumeName(world.id);
  fx.docker.writeVolumeFile(volume, "world/level.dat", "keep me");
  const before = fx.docker.requests.length;

  await runWorld(alpha);
  const again = fx.docker.requests.slice(before);
  expect(again.some((request) => request.path.startsWith("/containers/create"))).toBe(false);
  expect(
    again.some((request) => request.method === "PUT" && request.path.includes("/archive")),
  ).toBe(false);

  process.env.MC_MEMORY = "3G";
  await runWorld(alpha);
  expect(creates()).toBe(2);
  expect(fx.docker.readVolumeFile(volume, "world/level.dat")).toBe("keep me");
  expect(fx.docker.containers.get("minecraft-alpha")?.state).toBe("running");
  expect(fx.docker.requests.some((request) => request.path.includes("/minecraft-alpha/stop"))).toBe(
    true,
  );
});

test("different servers run concurrently and one world action is locked per server", async () => {
  await saveZip(alpha);
  await saveZip(beta);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let blocked = false;
  fx.docker.beforeRequest = async (method, pathname) => {
    if (method === "POST" && pathname === "/containers/minecraft-alpha/start" && !blocked) {
      blocked = true;
      await gate;
    }
  };

  const first = runWorld(alpha);
  while (!blocked) {
    await Bun.sleep(5);
  }
  await expect(runWorld(alpha)).rejects.toThrow("Another action is already running for alpha");
  await runWorld(beta);
  expect(fx.docker.containers.get("minecraft-beta")?.state).toBe("running");
  expect(fx.docker.containers.get("minecraft-alpha")?.state).not.toBe("running");

  release();
  await first;
  expect(fx.docker.containers.get("minecraft-alpha")?.state).toBe("running");
  expect(fx.docker.containers.get("minecraft-beta")?.state).toBe("running");
});

test("a failed world injection removes the half-created container so the next run can recover", async () => {
  await saveZip();
  fx.docker.overrides.push({
    method: "PUT",
    pathname: "/containers/minecraft-alpha/archive",
    status: 500,
    body: "disk full",
  });
  await expect(runWorld(alpha)).rejects.toThrow("disk full");
  expect(fx.docker.containers.has("minecraft-alpha")).toBe(false);
  expect(currentJob(alpha)?.error).toContain("disk full");
  expect(page({ worlds: [] })).toContain("No worlds saved yet.");

  fx.docker.overrides.length = 0;
  await runWorld(alpha);
  expect(fx.docker.containers.get("minecraft-alpha")?.state).toBe("running");
  expect(currentJob(alpha)?.error).toBeUndefined();
});

test("foreign containers are refused and stop leaves owned containers stopped", async () => {
  await saveZip();
  expect((await listWorldStatuses())[0].state).toBe("missing");
  await stopWorld(alpha);
  expect(currentJob(alpha)).toEqual({ zip: alpha, action: "stop", message: "stop finished" });

  fx.docker.addContainer("minecraft-alpha", { state: "running", labels: {} });
  await expect(runWorld(alpha)).rejects.toThrow(
    "Container minecraft-alpha exists and is not managed by this app",
  );
  await expect(stopWorld(alpha)).rejects.toThrow(
    "Container minecraft-alpha is not managed by this app",
  );

  fx.docker.addContainer("minecraft-alpha", { state: "running", labels: { [LOADER_LABEL]: "1" } });
  await stopWorld(alpha);
  expect(fx.docker.containers.get("minecraft-alpha")?.state).toBe("exited");
  expect((await listWorldStatuses())[0].state).toBe("exited");
});

test("unknown worlds and plugins fail without touching docker", async () => {
  await expect(runWorld("missing.zip")).rejects.toThrow("Unknown zip");
  await expect(stopWorld("missing.zip")).rejects.toThrow("Unknown zip");
  await saveZip();
  process.env.LOADER_PLUGINS = "not-a-plugin";
  await expect(runWorld(alpha)).rejects.toThrow("Unknown loader plugin: not-a-plugin");
  expect(currentJob(alpha)?.error).toBe("Unknown loader plugin: not-a-plugin");
  expect(fx.docker.requests).toHaveLength(0);
});

test("world zip bytes come from the upload directory at container creation time", async () => {
  await saveZip();
  await runWorld(alpha);
  const world = (await listWorlds())[0];
  const volume = volumeName(world.id);
  expect(fx.docker.readVolumeFile(volume, "anything")).toBeNull();
  expect(
    new TextDecoder().decode(
      fx.docker.containers.get("minecraft-alpha")?.files.get(`/worlds/${alpha}`),
    ),
  ).toBe(`zip-${alpha}`);
  expect(await readFile(join(fx.uploadDir, alpha), "utf8")).toBe(`zip-${alpha}`);
});
