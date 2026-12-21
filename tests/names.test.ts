import { expect, test } from "bun:test";
import { assignServerNames, containerName, serverNameForZip, slugify, zipStem } from "../src/names";

test("zipStem strips one numeric prefix and the extension", () => {
  expect(zipStem("1797687558529-speed-builders-52860.zip")).toBe("speed-builders-52860");
  expect(zipStem("123-456-name.zip")).toBe("456-name");
  expect(zipStem("Foo.ZIP")).toBe("Foo");
  expect(zipStem("plain.zip")).toBe("plain");
});

test("slugify lowercases and falls back when nothing remains", () => {
  expect(slugify("Hello World")).toBe("hello-world");
  expect(slugify("Speed Builders")).toBe("speed-builders");
  expect(slugify("---")).toBe("world");
  expect(slugify("!!!")).toBe("world");
});

test("assignServerNames reserves hub names and numbers later duplicates", () => {
  const names = assignServerNames(["2-parkour.zip", "hub.zip", "1-parkour.zip", "!!!.zip"]);
  expect(names.get("hub.zip")).toBe("hub-2");
  expect(names.get("1-parkour.zip")).toBe("parkour-2");
  expect(names.get("2-parkour.zip")).toBe("parkour-3");
  expect(names.get("!!!.zip")).toBe("world");
});

test("assignServerNames uses filename sort, not input order", () => {
  const forward = assignServerNames(["10-a.zip", "2-a.zip"]);
  const backward = assignServerNames(["2-a.zip", "10-a.zip"]);
  expect(forward.get("10-a.zip")).toBe("a");
  expect(forward.get("2-a.zip")).toBe("a-2");
  expect([...backward.entries()]).toEqual([...forward.entries()]);
});

test("serverNameForZip agrees with assignServerNames and rejects unknown files", () => {
  const zips = ["100-Alpha.zip", "200-Alpha.zip"];
  expect(serverNameForZip("100-Alpha.zip", zips)).toBe("alpha");
  expect(serverNameForZip("200-Alpha.zip", zips)).toBe("alpha-2");
  expect(() => serverNameForZip("missing.zip", zips)).toThrow("Unknown zip: missing.zip");
});

test("containerName prefixes the server name", () => {
  expect(containerName("alpha")).toBe("minecraft-alpha");
});
