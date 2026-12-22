import { expect, test } from "bun:test";
import { currentJob } from "../src/world-server";

test("each test file starts with no world jobs", () => {
  expect(currentJob("missing.zip")).toBeUndefined();
});
