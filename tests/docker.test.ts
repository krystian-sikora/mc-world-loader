import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import {
  containerLogs,
  createContainer,
  inspectContainer,
  isOwnedLoaderContainer,
  listLoaderContainers,
  LOADER_LABEL,
  startContainer,
  stopContainer,
} from "../src/docker";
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

test("inspect, start, stop, and logs follow Docker status codes", async () => {
  expect(await inspectContainer("missing")).toBeNull();
  expect(isOwnedLoaderContainer(null)).toBe(false);

  fx.docker.containers.set("box", {
    state: "exited",
    labels: { [LOADER_LABEL]: "1" },
    logs: "hello",
  });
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
  await stopContainer("box");
  expect(fx.docker.containers.get("box")?.state).toBe("exited");

  await stopContainer("missing");
  await expect(startContainer("missing")).rejects.toThrow("Docker start missing failed: 404");
  await expect(containerLogs("missing")).rejects.toThrow("Docker logs missing failed: 404");
});

test("accepted and failed Docker statuses are distinguished", async () => {
  fx.docker.overrides.push({
    method: "POST",
    pathname: "/containers/box/start",
    status: 304,
  });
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
});

test("listLoaderContainers asks Docker for this app's label", async () => {
  fx.docker.containers.set("owned", {
    state: "running",
    labels: { [LOADER_LABEL]: "1" },
    logs: "",
  });
  fx.docker.containers.set("other", { state: "running", labels: {}, logs: "" });

  const listed = await listLoaderContainers();
  expect(listed.map((item) => item.Names[0])).toEqual(["/owned"]);
  const path = fx.docker.requests.at(-1)?.path ?? "";
  expect(path).toContain("all=1");
  expect(path).toContain("mc-world-loader");
});

test("createContainer keeps the labels it was given", async () => {
  await createContainer({
    name: "minecraft-alpha",
    image: "paper",
    env: ["EULA=TRUE"],
    binds: ["/data"],
    network: "minecraft_test",
    alias: "alpha",
    labels: { [LOADER_LABEL]: "1", "mc-world-loader.name": "alpha" },
  });
  const info = await inspectContainer("minecraft-alpha");
  expect(info?.Labels["mc-world-loader.name"]).toBe("alpha");
  expect(isOwnedLoaderContainer(info)).toBe(true);

  fx.docker.containers.set("foreign", { state: "running", labels: { app: "other" }, logs: "" });
  expect(isOwnedLoaderContainer(await inspectContainer("foreign"))).toBe(false);
});

test("an empty Docker body does not parse as JSON", async () => {
  fx.docker.overrides.push({
    method: "GET",
    pathname: "/containers/json",
    status: 200,
    body: "",
  });
  expect(await listLoaderContainers()).toBeUndefined();
});

test("a Docker error body is included in the thrown message", async () => {
  fx.docker.overrides.push({
    method: "GET",
    pathname: "/containers/json",
    status: 500,
    body: "down",
  });
  await expect(listLoaderContainers()).rejects.toThrow("Docker GET /containers/json?all=1");
});
