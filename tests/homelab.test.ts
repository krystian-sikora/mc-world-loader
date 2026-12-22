import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { listWorlds } from "../src/registry";
import { volumeName } from "../src/names";
import { loadPlugins } from "../src/plugins";
import { registerHubServer } from "../src/plugins/homelab-hub/hub";
import { currentJob, listWorldStatuses, runWorld } from "../src/world-server";
import {
  createFixture,
  NO_VELOCITY_YAML,
  VELOCITY_DISABLED_YAML,
  VELOCITY_ENABLED_YAML,
  writePaperConfig,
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
  fx.enableHub();
});

const zip = "100-Alpha.zip";
const PAPER = "config/paper-global.yml";

function restarts(): string[] {
  return fx.docker.requests
    .filter((request) => request.method === "POST" && request.path.includes("/restart"))
    .map((request) => request.path);
}

function calls(action: string, name = "minecraft-alpha"): number {
  return fx.docker.requests.filter(
    (request) => request.method === "POST" && request.path.includes(`/${name}/${action}`),
  ).length;
}

async function saveZip(): Promise<void> {
  await writeFile(join(fx.uploadDir, zip), "zip");
}

async function firstBootWrites(yaml: string): Promise<void> {
  let done = false;
  fx.docker.beforeRequest = async (method, pathname) => {
    if (method === "POST" && pathname === "/containers/minecraft-alpha/start" && !done) {
      done = true;
      await writePaperConfig(fx, zip, yaml);
    }
  };
}

test("the plugin is selected explicitly and nothing is loaded by default", () => {
  expect(loadPlugins().map((plugin) => plugin.name)).toEqual(["homelab-hub"]);
  expect(loadPlugins(" homelab-hub , homelab-hub ").map((plugin) => plugin.name)).toEqual([
    "homelab-hub",
    "homelab-hub",
  ]);
  expect(loadPlugins("")).toEqual([]);
  expect(() => loadPlugins("missing")).toThrow("Unknown loader plugin: missing");
});

test("disabled plugin does not read hub files and servers remain online-mode and direct", async () => {
  await fx.reset();
  await saveZip();
  await runWorld(zip);
  const create = JSON.parse(
    fx.docker.requests.find((request) => request.path.startsWith("/containers/create"))?.body ??
      "{}",
  ) as { Env: string[]; HostConfig: Record<string, unknown> };
  expect(create.Env).toContain("ONLINE_MODE=true");
  expect(create.HostConfig.NetworkMode).toBeUndefined();
  expect(create.HostConfig.PortBindings).toBeDefined();
  expect(restarts()).toEqual([]);
  expect((await listWorldStatuses())[0].directPort).toBe(25565);
});

test("enabled plugin uses the hub network, offline mode, and no host port", async () => {
  await saveZip();
  await firstBootWrites(VELOCITY_DISABLED_YAML);
  await runWorld(zip);

  const create = JSON.parse(
    fx.docker.requests.find((request) => request.path.startsWith("/containers/create"))?.body ??
      "{}",
  ) as {
    Env: string[];
    HostConfig: { NetworkMode?: string; PortBindings?: unknown };
    NetworkingConfig: { EndpointsConfig: { minecraft_test: { Aliases: string[] } } };
  };
  expect(create.Env).toContain("ONLINE_MODE=false");
  expect(create.HostConfig.NetworkMode).toBe("minecraft_test");
  expect(create.HostConfig.PortBindings).toBeUndefined();
  expect(create.NetworkingConfig.EndpointsConfig.minecraft_test.Aliases).toEqual(["alpha"]);

  const world = (await listWorlds())[0];
  expect(world.directPort).toBeUndefined();
  expect(fx.docker.readVolumeFile(volumeName(world.id), PAPER)).toBe(`proxies:
  velocity:
    enabled: true
    online-mode: false
    secret: 's''ecret'
`);
  expect(await readFile(fx.velocityToml, "utf8")).toContain('alpha = "alpha:25565"');
  expect(await readFile(fx.autostopperConfig, "utf8")).toContain(
    "server_name: alpha\n    container_name: minecraft-alpha",
  );
  expect(restarts()).toEqual(["/containers/mc-proxy/restart?t=20"]);
  expect(calls("start")).toBe(2);
  expect(calls("stop")).toBe(1);
  expect(fx.docker.containers.get("minecraft-alpha")?.state).toBe("running");
  expect((await listWorldStatuses())[0].address).toBeUndefined();
});

test("already-forwarded servers skip the first boot and duplicate registration", async () => {
  await saveZip();
  await writePaperConfig(fx, zip, VELOCITY_ENABLED_YAML);
  await runWorld(zip);
  expect(calls("start")).toBe(1);
  expect(calls("stop")).toBe(0);
  expect(restarts()).toHaveLength(1);

  const before = fx.docker.requests.length;
  await runWorld(zip);
  const again = fx.docker.requests.slice(before);
  expect(again.some((request) => request.path.includes("/start"))).toBe(true);
  expect(again.some((request) => request.path.includes("/stop"))).toBe(false);
  expect(restarts()).toHaveLength(1);
});

test("a paper config without a velocity section fails the run before registration", async () => {
  await saveZip();
  await firstBootWrites(NO_VELOCITY_YAML);
  await expect(runWorld(zip)).rejects.toThrow("paper-global.yml is missing a velocity section");
  expect(currentJob(zip)?.error).toBe("paper-global.yml is missing a velocity section");
  expect(await readFile(fx.velocityToml, "utf8")).not.toContain("alpha =");
  expect(restarts()).toEqual([]);
});

test("plugin settings are only required when the plugin is enabled", async () => {
  await saveZip();
  delete process.env.HUB_SECRET_FILE;
  await firstBootWrites(VELOCITY_DISABLED_YAML);
  await expect(runWorld(zip)).rejects.toThrow("ENOENT");
  expect(fx.docker.containers.get("minecraft-alpha")?.state).toBe("exited");
});

test("registerHubServer inserts the server and restarts the proxy once", async () => {
  expect(await registerHubServer("alpha")).toBe(true);
  const toml = await readFile(fx.velocityToml, "utf8");
  expect(toml).toContain('hub = "hub:25565"');
  expect(toml).toContain('alpha = "alpha:25565"\ntry =');
  const yaml = await readFile(fx.autostopperConfig, "utf8");
  expect(yaml).toContain("server_name: alpha\n    container_name: minecraft-alpha\n# Example:");
  expect(restarts()).toEqual(["/containers/mc-proxy/restart?t=20"]);

  expect(await registerHubServer("alpha")).toBe(false);
  expect(await readFile(fx.velocityToml, "utf8")).toBe(toml);
  expect(await readFile(fx.autostopperConfig, "utf8")).toBe(yaml);
  expect(restarts()).toEqual(["/containers/mc-proxy/restart?t=20"]);
});

test("concurrent registrations do not lose entries", async () => {
  await Promise.all(["one", "two", "three"].map((name) => registerHubServer(name)));
  const toml = await readFile(fx.velocityToml, "utf8");
  const yaml = await readFile(fx.autostopperConfig, "utf8");
  for (const name of ["one", "two", "three"]) {
    expect(toml).toContain(`${name} = "${name}:25565"`);
    expect(yaml).toContain(`server_name: ${name}\n`);
  }
  expect(restarts()).toHaveLength(3);
});

test("a shorter server name does not match a longer one", async () => {
  await writeFile(
    fx.autostopperConfig,
    `monitored_servers:
  - server_name: parkour
    container_name: minecraft-parkour
# Example:
`,
  );
  await writeFile(
    fx.velocityToml,
    `[servers]
hub = "hub:25565"
parkour = "parkour:25565"

try = [
  "hub"
]
`,
  );
  expect(await registerHubServer("park")).toBe(true);
  expect(await readFile(fx.velocityToml, "utf8")).toContain('park = "park:25565"');
  expect(await readFile(fx.autostopperConfig, "utf8")).toContain("server_name: park\n");
});

test("hub-2 is added beside hub and missing sections are rejected", async () => {
  expect(await registerHubServer("hub-2")).toBe(true);
  expect(await readFile(fx.velocityToml, "utf8")).toContain('hub-2 = "hub-2:25565"');

  await fx.reset();
  fx.enableHub();
  await writeFile(fx.velocityToml, "[forced-hosts]\n");
  await expect(registerHubServer("alpha")).rejects.toThrow(
    "velocity.toml is missing a [servers] section",
  );
  expect(restarts()).toEqual([]);

  await fx.reset();
  fx.enableHub();
  await writeFile(fx.autostopperConfig, "enabled: true\n");
  await expect(registerHubServer("alpha")).rejects.toThrow(
    "autostopper config is missing monitored_servers",
  );
  expect(restarts()).toEqual([]);
});

test("a servers table without try and autostopper without an example still receive entries", async () => {
  await writeFile(fx.velocityToml, '[servers]\nhub = "hub:25565"\n');
  await writeFile(
    fx.autostopperConfig,
    "monitored_servers:\n  - server_name: hub\n    container_name: minecraft-hub\n",
  );
  expect(await registerHubServer("alpha")).toBe(true);
  expect(await readFile(fx.velocityToml, "utf8")).toBe(
    '[servers]\nalpha = "alpha:25565"\nhub = "hub:25565"\n',
  );
  expect(await readFile(fx.autostopperConfig, "utf8")).toContain(
    "  - server_name: alpha\n    container_name: minecraft-alpha\n",
  );
});

test("a proxy restart failure is surfaced", async () => {
  fx.docker.overrides.push({
    method: "POST",
    pathname: "/containers/mc-proxy/restart",
    status: 500,
    body: "proxy down",
  });
  await expect(registerHubServer("alpha")).rejects.toThrow("Docker restart mc-proxy failed: 500");
});
