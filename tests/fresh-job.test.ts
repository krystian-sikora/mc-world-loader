import { expect, test } from "bun:test";
import { currentJob } from "../src/world-server";

test("each test file starts with an empty world job", () => {
  expect(currentJob()).toEqual({});
});
