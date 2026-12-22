import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import {
  containerLogs,
  createContainer,
  getContainerArchive,
  inspectContainer,
  isOwnedLoaderContainer,
  listLoaderContainers,
  LOADER_LABEL,
  publishedHostPorts,
  putContainerArchive,
  removeContainer,
  restartContainer,
  startContainer,
  stopContainer,
} from "../src/docker";
import { buildTar, readTar } from "../src/tar";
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

test("inspect, start, stop, restart, remove, and logs follow Docker status codes", async () => {
  expect(await inspectContainer("missing")).toBeNull();
  expect(isOwnedLoaderContainer(null)).toBe(false);

  fx.docker.addContainer("box", { labels: { [LOADER_LABEL]: "1" }, logs: "hello" });
  const info = await inspectContainer("box");
  expect(info).toMatchObject({
    Id: "box",
    Names: ["/box"],
    State: "exited",
    Labels: { [LOADER_LABEL]: "1" },
  });
  expect(isOwnedLoaderContainer(info)).toBe(true);

  await startContainer("box");
  expect(fx.docker.containers.get("box")?.state).toBe("running");
  expect(await containerLogs("box")).toBe("hello");
  await restartContainer("box");
  expect(fx.docker.containers.get("box")?.state).toBe("running");
  await stopContainer("box");
  expect(fx.docker.containers.get("box")?.state).toBe("exited");
  await removeContainer("box");
  expect(fx.docker.containers.has("box")).toBe(false);
  await removeContainer("missing");

  await stopContainer("missing");
  await expect(startContainer("missing")).rejects.toThrow("Docker start missing failed: 404");
  await expect(containerLogs("missing")).rejects.toThrow("Docker logs missing failed: 404");
  await expect(restartContainer("missing")).rejects.toThrow("Docker restart missing failed: 404");
});

test("accepted and failed Docker statuses are distinguished", async () => {
  fx.docker.overrides.push({ method: "POST", pathname: "/containers/box/start", status: 304 });
  await startContainer("box");

  fx.docker.overrides.push({
    method: "POST",
    pathname: "/containers/box/stop",
    status: 500,
    body: "no",
  });
  await expect(stopContainer("box")).rejects.toThrow("Docker stop box failed: 500");

  fx.docker.overrides.push({
    method: "GET",
    pathname: "/containers/box/json",
    status: 500,
    body: "boom",
  });
  await expect(inspectContainer("box")).rejects.toThrow("Docker inspect box failed: 500");

  fx.docker.overrides.push({
    method: "DELETE",
    pathname: "/containers/box",
    status: 500,
    body: "busy",
  });
  await expect(removeContainer("box")).rejects.toThrow("Docker remove box failed: 500");
});

test("listLoaderContainers and publishedHostPorts query the right Docker endpoints", async () => {
  fx.docker.addContainer("owned", {
    state: "running",
    labels: { [LOADER_LABEL]: "1" },
    ports: [{ PublicPort: 25566 }],
  });
  fx.docker.addContainer("other", { state: "running", ports: [{ PublicPort: 25567 }] });

  const listed = await listLoaderContainers();
  expect(listed.map((item) => item.Names[0])).toEqual(["/owned"]);
  expect(fx.docker.requests.at(-1)?.path).toContain("mc-world-loader");
  expect([...(await publishedHostPorts())].sort()).toEqual([25566, 25567]);
});

test("createContainer sends named volumes, network details, and port bindings", async () => {
  await createContainer({
    name: "minecraft-alpha",
    image: "paper",
    env: ["EULA=TRUE"],
    mounts: [{ source: "mc-world-loader-id", target: "/data" }],
    network: "minecraft_test",
    alias: "alpha",
    labels: { [LOADER_LABEL]: "1", "mc-world-loader.name": "alpha" },
    portBindings: { "25565/tcp": [{ HostIp: "0.0.0.0", HostPort: "25565" }] },
  });
  const createBody = fx.docker.requests.find((request) =>
    request.path.startsWith("/containers/create"),
  )?.body;
  const info = await inspectContainer("minecraft-alpha");
  expect(info?.Labels["mc-world-loader.name"]).toBe("alpha");
  expect(isOwnedLoaderContainer(info)).toBe(true);
  expect(fx.docker.containers.get("minecraft-alpha")?.mounts).toEqual([
    { Type: "volume", Source: "mc-world-loader-id", Target: "/data" },
  ]);
  expect(fx.docker.containers.get("minecraft-alpha")?.ports).toEqual([{ PublicPort: 25565 }]);
  const body = JSON.parse(createBody ?? "{}") as {
    HostConfig: { NetworkMode: string };
    NetworkingConfig: { EndpointsConfig: { minecraft_test: { Aliases: string[] } } };
  };
  expect(body.HostConfig.NetworkMode).toBe("minecraft_test");
  expect(body.NetworkingConfig.EndpointsConfig.minecraft_test.Aliases).toEqual(["alpha"]);
});

test("container archive helpers read, write, and report absent files", async () => {
  await createContainer({
    name: "box",
    image: "paper",
    env: [],
    mounts: [{ source: "volume-1", target: "/data" }],
    labels: {},
  });
  expect(await getContainerArchive("box", "/data/config/paper-global.yml")).toBeNull();
  await putContainerArchive(
    "box",
    "/data",
    buildTar([{ name: "config/paper-global.yml", data: new TextEncoder().encode("hello") }]),
  );
  const archive = await getContainerArchive("box", "/data/config/paper-global.yml");
  expect(new TextDecoder().decode(readTar(archive ?? new Uint8Array())[0]?.data)).toBe("hello");
  expect(fx.docker.readVolumeFile("volume-1", "config/paper-global.yml")).toBe("hello");

  fx.docker.overrides.push({
    method: "GET",
    pathname: "/containers/box/archive",
    status: 500,
    body: "broken",
  });
  await expect(getContainerArchive("box", "/data/x")).rejects.toThrow(
    "Docker archive read box:/data/x failed",
  );
  fx.docker.overrides.push({
    method: "PUT",
    pathname: "/containers/box/archive",
    status: 500,
    body: "broken",
  });
  await expect(putContainerArchive("box", "/data", new Uint8Array())).rejects.toThrow(
    "Docker archive write box:/data failed",
  );
});

test("an empty Docker body does not parse as JSON and errors include the endpoint", async () => {
  fx.docker.overrides.push({ method: "GET", pathname: "/containers/json", status: 200, body: "" });
  expect(await listLoaderContainers()).toBeUndefined();
  fx.docker.overrides.length = 0;

  fx.docker.overrides.push({
    method: "GET",
    pathname: "/containers/json",
    status: 500,
    body: "down",
  });
  await expect(listLoaderContainers()).rejects.toThrow("Docker GET /containers/json?all=1");
});
