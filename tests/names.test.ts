import { expect, test } from "bun:test";
import {
  allocateServerName,
  containerName,
  initialUsedNames,
  slugify,
  volumeName,
  zipStem,
} from "../src/names";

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

test("allocated names avoid reserved and already assigned names forever", () => {
  const used = initialUsedNames();
  expect(allocateServerName("hub.zip", used)).toBe("hub-2");
  expect(allocateServerName("1-parkour.zip", used)).toBe("parkour-2");
  expect(allocateServerName("2-parkour.zip", used)).toBe("parkour-3");
  expect(allocateServerName("!!!.zip", used)).toBe("world");
});

test("container and volume names are derived from stable identity", () => {
  expect(containerName("alpha")).toBe("minecraft-alpha");
  expect(volumeName("abc-123")).toBe("mc-world-loader-abc-123");
});
