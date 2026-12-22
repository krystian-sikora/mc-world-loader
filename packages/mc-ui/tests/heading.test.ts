import { expect, test } from "bun:test";
import { example, heading, styles, title } from "../src/components/heading.ts";

test("heading escapes text and supports level 2", () => {
  expect(heading({ text: "A & B" })).toContain("A &amp; B");
  expect(heading({ text: "Saved", level: 2 })).toContain("<h2");
});

test("heading catalog sample uses the component title and styles", () => {
  expect(title).toBe("Heading");
  expect(styles).toContain(".mc-heading");
  expect(example()).toContain("Minecraft world upload");
  expect(example()).toContain("Saved worlds");
});
