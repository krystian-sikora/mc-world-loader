import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { createContainer } from "../src/docker";
import {
  copyWorldIntoContainer,
  readServerFile,
  safeRelativePath,
  waitForServerFile,
  writeServerFile,
} from "../src/server-files";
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

async function box(): Promise<void> {
  await createContainer({
    name: "box",
    image: "paper",
    env: [],
    mounts: [{ source: "volume-1", target: "/data" }],
    labels: {},
  });
}

test("server files are read and written through the data volume", async () => {
  await box();
  expect(await readServerFile("box", "config/paper-global.yml")).toBeNull();
  await writeServerFile("box", "config/paper-global.yml", "secret: 'x'");
  expect(fx.docker.readVolumeFile("volume-1", "config/paper-global.yml")).toBe("secret: 'x'");
  expect(await readServerFile("box", "config/paper-global.yml")).toBe("secret: 'x'");
  await writeServerFile("box", "server.properties", "online-mode=false\n");
  expect(fx.docker.readVolumeFile("volume-1", "server.properties")).toBe("online-mode=false\n");
});

test("world zip is injected outside the persistent data volume", async () => {
  await box();
  await copyWorldIntoContainer("box", "100-Alpha.zip", new Uint8Array([0x50, 0x4b, 1]));
  expect(fx.docker.containers.get("box")?.files.get("/worlds/100-Alpha.zip")).toEqual(
    new Uint8Array([0x50, 0x4b, 1]),
  );
  expect(fx.docker.readVolumeFile("volume-1", "worlds/100-Alpha.zip")).toBeNull();
});

test("unsafe relative paths are rejected", async () => {
  for (const path of ["", "/etc/passwd", "../secret", "config//x", "./x", "a\\b"]) {
    expect(() => safeRelativePath(path)).toThrow("Invalid server file path");
  }
  expect(safeRelativePath("config/paper-global.yml")).toBe("config/paper-global.yml");
});

test("waiting finds a file that appears after startup", async () => {
  await box();
  await writeServerFile("box", "config/paper-global.yml", "ready");
  await waitForServerFile("box", "config/paper-global.yml", 1000);
});
