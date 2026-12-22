import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { allocateDirectPort, listWorlds, registryPath, worldForZip } from "../src/registry";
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

test("server names and ids stay fixed when other worlds are uploaded", async () => {
  await writeFile(join(fx.uploadDir, "100-parkour.zip"), "a");
  const first = await listWorlds();
  expect(first).toHaveLength(1);
  expect(first[0].serverName).toBe("parkour-2");
  const id = first[0].id;

  await writeFile(join(fx.uploadDir, "050-parkour.zip"), "b");
  const second = await listWorlds();
  expect(second.map((world) => world.zip)).toEqual(["100-parkour.zip", "050-parkour.zip"]);
  expect(second[0]).toMatchObject({ serverName: "parkour-2", id });
  expect(second[1].serverName).toBe("parkour-3");

  await writeFile(join(fx.uploadDir, "hub.zip"), "c");
  expect((await listWorlds()).find((world) => world.zip === "hub.zip")?.serverName).toBe("hub-2");

  const stored = JSON.parse(await readFile(registryPath(), "utf8")) as { worlds: unknown[] };
  expect(stored.worlds).toHaveLength(3);
  expect((await worldForZip("100-parkour.zip")).id).toBe(id);
  await expect(worldForZip("missing.zip")).rejects.toThrow("Unknown zip");
});

test("direct ports are leased once and avoid reservations and published ports", async () => {
  await writeFile(join(fx.uploadDir, "100-a.zip"), "a");
  await writeFile(join(fx.uploadDir, "200-b.zip"), "b");
  fx.docker.addContainer("other", { ports: [{ PublicPort: 25565 }] });

  const first = await allocateDirectPort("100-a.zip", 25565, 3);
  expect(first.directPort).toBe(25566);
  expect((await allocateDirectPort("100-a.zip", 25565, 3)).directPort).toBe(25566);

  const second = await allocateDirectPort("200-b.zip", 25565, 3);
  expect(second.directPort).toBe(25567);
  expect((await listWorlds()).map((world) => world.directPort)).toEqual([25567, 25566]);
});

test("port exhaustion is an error and does not wedge later registry calls", async () => {
  await writeFile(join(fx.uploadDir, "100-a.zip"), "a");
  fx.docker.addContainer("other", { ports: [{ PublicPort: 3000 }] });
  await expect(allocateDirectPort("100-a.zip", 3000, 1)).rejects.toThrow(
    "No free direct-connect port in range 3000-3000",
  );
  await expect(allocateDirectPort("missing.zip", 3000, 1)).rejects.toThrow("Unknown zip");
  expect((await allocateDirectPort("100-a.zip", 3001, 1)).directPort).toBe(3001);
});

test("invalid registry state is reported instead of silently discarded", async () => {
  await writeFile(join(fx.uploadDir, "100-a.zip"), "a");
  const { mkdir } = await import("node:fs/promises");
  await mkdir(join(fx.root, "state"), { recursive: true });
  await writeFile(registryPath(), "not json");
  await expect(listWorlds()).rejects.toThrow();
});
