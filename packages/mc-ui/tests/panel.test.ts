import { expect, test } from "bun:test";
import { example, panel, styles, title } from "../src/components/panel.ts";

test("panel wraps trusted child HTML", () => {
  expect(panel("<p>Inside</p>")).toBe(`<section class="mc-panel"><p>Inside</p></section>`);
});

test("panel catalog sample uses the component title and styles", () => {
  expect(title).toBe("Panel");
  expect(styles).toContain(".mc-panel");
  expect(example()).toContain("Inventory-style panel");
});
