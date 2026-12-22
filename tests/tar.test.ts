import { expect, test } from "bun:test";
import { buildTar, readTar } from "../src/tar";

test("tar archives round-trip files, padding, and parent directories", () => {
  const archive = buildTar([
    { name: "worlds/world.zip", data: new Uint8Array([0x50, 0x4b, 1]) },
    { name: "config/paper-global.yml", data: new TextEncoder().encode("enabled: true") },
  ]);
  expect(archive.byteLength % 512).toBe(0);
  const entries = readTar(archive);
  expect(entries.find((entry) => entry.name === "worlds")?.data).toBeUndefined();
  expect(
    new TextDecoder().decode(entries.find((entry) => entry.name === "worlds/world.zip")?.data),
  ).toContain("PK");
  expect(
    new TextDecoder().decode(
      entries.find((entry) => entry.name === "config/paper-global.yml")?.data,
    ),
  ).toBe("enabled: true");
});

test("tar uses the prefix field for names longer than 100 characters", () => {
  const name = `${"a".repeat(80)}/${"b".repeat(80)}`;
  const archive = buildTar([{ name, data: new TextEncoder().encode("x") }]);
  expect(readTar(archive).find((entry) => entry.name === name)?.data?.[0]).toBe(120);
});

test("tar rejects names that cannot be represented and truncated archives", () => {
  expect(() => buildTar([{ name: "x".repeat(300), data: new Uint8Array() }])).toThrow(
    "Tar entry name is too long",
  );
  const archive = buildTar([{ name: "short", data: new TextEncoder().encode("hello world") }]);
  expect(() => readTar(archive.subarray(0, 520))).toThrow("Truncated tar archive");
});
