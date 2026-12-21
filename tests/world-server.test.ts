import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LOADER_LABEL } from "../src/docker";
import { page } from "../src/page";
import {
  currentJob,
  listWorldStatuses,
  runWorld,
  stopWorld,
  worldsReady,
} from "../src/world-server";
import {
  createFixture,
  writePaperConfig,
  NO_VELOCITY_YAML,
  VELOCITY_DISABLED_YAML,
  VELOCITY_ENABLED_YAML,
  type Fixture,
} from "./fixture";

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

const zip = "100-Alpha.zip";

async function saveZip(): Promise<void> {
  await writeFile(join(fx.uploadDir, zip), "zip");
}

function own(name: string, state: string): void {
  fx.docker.containers.set(name, {
    state,
    labels: { [LOADER_LABEL]: "1" },
    logs: "Done (1.0s)!",
  });
}

function calls(action: string, name: string): number {
  return fx.docker.requests.filter(
    (request) => request.method === "POST" && request.path.includes(`/${name}/${action}`),
  ).length;
}

test("a second world action is rejected while one is running", async () => {
  const first = runWorld("missing.zip");
  const second = runWorld("other.zip");
  await expect(second).rejects.toThrow("Another world action is already running");
  await expect(first).rejects.toThrow("Unknown zip");
  expect(currentJob()).toEqual({ zip: "missing.zip", action: "run", error: "Unknown zip" });
  expect(page({ worlds: [] })).toContain("<p>Error: Unknown zip</p>");
});

test("runWorld creates the Paper container, registers the hub, and starts it", async () => {
  process.env.MINIGAME_VERSION = "1.21.4";
  process.env.MINIGAME_MEMORY = "2G";
  await saveZip();
  await writePaperConfig(fx, "alpha", VELOCITY_ENABLED_YAML);

  await runWorld(zip);

  const create = fx.docker.requests.find((request) =>
    request.path.startsWith("/containers/create"),
  );
  expect(create).toBeDefined();
  const body = JSON.parse(create?.body ?? "{}") as {
    Image: string;
    Env: string[];
    Labels: Record<string, string>;
    HostConfig: { NetworkMode: string; Binds: string[] };
    NetworkingConfig: { EndpointsConfig: Record<string, { Aliases: string[] }> };
  };
  expect(body.Image).toContain("itzg/minecraft-server@sha256:70ebeef");
  expect(body.Env).toEqual([
    "EULA=TRUE",
    "TYPE=PAPER",
    "VERSION=1.21.4",
    "ONLINE_MODE=false",
    "ENABLE_RCON=true",
    "RCON_PASSWORD=test-rcon",
    "MEMORY=2G",
    `WORLD=/worlds/${zip}`,
  ]);
  expect(body.Labels).toEqual({
    [LOADER_LABEL]: "1",
    "mc-world-loader.zip": zip,
    "mc-world-loader.name": "alpha",
  });
  expect(body.HostConfig.NetworkMode).toBe("minecraft_test");
  expect(body.HostConfig.Binds).toEqual([
    `${join(fx.hostMinigamesDir, "alpha", "data")}:/data`,
    `${fx.uploadDir}:/worlds:ro`,
  ]);
  expect(body.NetworkingConfig.EndpointsConfig.minecraft_test?.Aliases).toEqual(["alpha"]);
  expect(await readFile(fx.velocityToml, "utf8")).toContain('alpha = "alpha:25565"');
  expect(await readFile(fx.autostopperConfig, "utf8")).toContain("container_name: minecraft-alpha");
  expect(fx.docker.containers.get("minecraft-alpha")?.state).toBe("running");
  expect(fx.docker.containers.get("mc-proxy")?.state).toBe("running");
  expect(currentJob()).toEqual({ zip, action: "run", message: "run finished" });
  expect(calls("stop", "minecraft-alpha")).toBe(0);

  const before = fx.docker.requests.length;
  await runWorld(zip);
  const again = fx.docker.requests.slice(before);
  expect(again.some((request) => request.path.includes("/create"))).toBe(false);
  expect(again.some((request) => request.path.includes("/restart"))).toBe(false);
  expect(currentJob().message).toBe("run finished");
});

test("runWorld stops other loader worlds and leaves the proxy alone", async () => {
  await saveZip();
  await writePaperConfig(fx, "alpha", VELOCITY_ENABLED_YAML);
  own("minecraft-alpha", "exited");
  own("minecraft-other", "running");
  own("minecraft-idle", "exited");

  await runWorld(zip);

  expect(fx.docker.containers.get("minecraft-other")?.state).toBe("exited");
  expect(fx.docker.containers.get("minecraft-idle")?.state).toBe("exited");
  expect(fx.docker.containers.get("minecraft-alpha")?.state).toBe("running");
  expect(fx.docker.containers.get("mc-proxy")?.state).toBe("running");
});

test("runWorld boots until paper-global.yml appears", async () => {
  await saveZip();
  own("minecraft-alpha", "exited");
  fx.docker.beforeRequest = async (method, pathname) => {
    if (method === "POST" && pathname === "/containers/minecraft-alpha/start") {
      await writePaperConfig(fx, "alpha", VELOCITY_DISABLED_YAML);
      fx.docker.beforeRequest = null;
    }
  };

  await runWorld(zip);

  expect(
    await readFile(join(fx.minigamesDir, "alpha", "data", "config", "paper-global.yml"), "utf8"),
  ).toContain("secret: 's''ecret'");
  expect(calls("start", "minecraft-alpha")).toBe(2);
  expect(calls("stop", "minecraft-alpha")).toBe(1);
});

test("runWorld enables Velocity and quotes the secret", async () => {
  await saveZip();
  await writePaperConfig(fx, "alpha", VELOCITY_DISABLED_YAML);
  own("minecraft-alpha", "exited");

  await runWorld(zip);

  expect(
    await readFile(join(fx.minigamesDir, "alpha", "data", "config", "paper-global.yml"), "utf8"),
  ).toBe(`proxies:
  velocity:
    enabled: true
    online-mode: false
    secret: 's''ecret'
`);
  expect(calls("start", "minecraft-alpha")).toBe(2);
  expect(calls("stop", "minecraft-alpha")).toBe(1);
});

test("runWorld reports a paper config without a velocity section", async () => {
  await saveZip();
  await writePaperConfig(fx, "alpha", NO_VELOCITY_YAML);
  own("minecraft-alpha", "exited");

  await expect(runWorld(zip)).rejects.toThrow("paper-global.yml is missing a velocity section");
  expect(currentJob().error).toBe("paper-global.yml is missing a velocity section");
  expect(page({ worlds: [] })).toContain("Error: paper-global.yml is missing a velocity section");
});

test("runWorld refuses a container it does not own", async () => {
  await saveZip();
  fx.docker.containers.set("minecraft-alpha", { state: "running", labels: {}, logs: "" });
  await expect(runWorld(zip)).rejects.toThrow(
    "Container minecraft-alpha exists and is not managed by this app",
  );
});

test("runWorld requires the RCON password before it creates a container", async () => {
  await saveZip();
  delete process.env.MC_RCON_PASSWORD;
  await expect(runWorld(zip)).rejects.toThrow("MC_RCON_PASSWORD is not set");
});

test("stopWorld stops an owned container and ignores one that was never created", async () => {
  await saveZip();
  await stopWorld(zip);
  expect(currentJob()).toEqual({ zip, action: "stop", message: "stop finished" });
  expect(calls("stop", "minecraft-alpha")).toBe(0);

  own("minecraft-alpha", "running");
  await stopWorld(zip);
  expect(fx.docker.containers.get("minecraft-alpha")?.state).toBe("exited");
});

test("stopWorld refuses a container it does not own", async () => {
  await saveZip();
  fx.docker.containers.set("minecraft-alpha", { state: "running", labels: {}, logs: "" });
  await expect(stopWorld(zip)).rejects.toThrow(
    "Container minecraft-alpha is not managed by this app",
  );
});

test("listWorldStatuses reports Docker state for every saved zip", async () => {
  await writeFile(join(fx.uploadDir, "200-Beta.zip"), "b");
  await writeFile(join(fx.uploadDir, zip), "a");
  own("minecraft-alpha", "running");

  expect(await listWorldStatuses()).toEqual([
    {
      zip: "200-Beta.zip",
      serverName: "beta",
      container: "minecraft-beta",
      state: "missing",
    },
    {
      zip,
      serverName: "alpha",
      container: "minecraft-alpha",
      state: "running",
    },
  ]);
});

test("worldsReady follows the RCON password", () => {
  expect(worldsReady()).toBe(true);
  delete process.env.MC_RCON_PASSWORD;
  expect(worldsReady()).toBe(false);
});
