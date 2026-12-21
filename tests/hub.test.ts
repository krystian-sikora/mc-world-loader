import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { createFixture, type Fixture } from "./fixture";
import { registerHubServer } from "../src/hub";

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

function restarts(): string[] {
  return fx.docker.requests
    .filter((request) => request.method === "POST" && request.path.includes("/restart"))
    .map((request) => request.path);
}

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
  const toml = await readFile(fx.velocityToml, "utf8");
  expect(toml).toContain('park = "park:25565"');
  expect(toml).toContain('parkour = "parkour:25565"');
  const yaml = await readFile(fx.autostopperConfig, "utf8");
  expect(yaml).toContain("server_name: park\n");
  expect(yaml).toContain("server_name: parkour\n");
});

test("hub-2 is added beside hub", async () => {
  expect(await registerHubServer("hub-2")).toBe(true);
  const toml = await readFile(fx.velocityToml, "utf8");
  expect(toml).toContain('hub = "hub:25565"');
  expect(toml).toContain('hub-2 = "hub-2:25565"');
});

test("a servers table without try still receives the new line", async () => {
  await writeFile(fx.velocityToml, '[servers]\nhub = "hub:25565"\n');
  expect(await registerHubServer("alpha")).toBe(true);
  expect(await readFile(fx.velocityToml, "utf8")).toBe(
    '[servers]\nalpha = "alpha:25565"\nhub = "hub:25565"\n',
  );
});

test("autostopper entries append when there is no example comment", async () => {
  await writeFile(
    fx.autostopperConfig,
    "monitored_servers:\n  - server_name: hub\n    container_name: minecraft-hub\n",
  );
  expect(await registerHubServer("alpha")).toBe(true);
  expect(await readFile(fx.autostopperConfig, "utf8")).toBe(
    `monitored_servers:
  - server_name: hub
    container_name: minecraft-hub
  - server_name: alpha
    container_name: minecraft-alpha
`,
  );
});

test("missing hub sections fail before the proxy restarts", async () => {
  await writeFile(fx.velocityToml, "[forced-hosts]\n");
  await expect(registerHubServer("alpha")).rejects.toThrow(
    "velocity.toml is missing a [servers] section",
  );
  expect(restarts()).toEqual([]);

  await fx.reset();
  await writeFile(fx.autostopperConfig, "enabled: true\n");
  await expect(registerHubServer("alpha")).rejects.toThrow(
    "autostopper config is missing monitored_servers",
  );
  expect(restarts()).toEqual([]);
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
