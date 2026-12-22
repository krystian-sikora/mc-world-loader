import { expect, test } from "bun:test";
import { button, example, styles, title } from "../src/components/button.ts";

test("button escapes the label and defaults to type button", () => {
  expect(button({ label: `Run <zip>` })).toContain("Run &lt;zip&gt;");
  expect(button({ label: "Run" })).toContain('type="button"');
  expect(button({ label: "Upload", type: "submit" })).toContain('type="submit"');
});

test("button catalog sample uses the component title and styles", () => {
  expect(title).toBe("Button");
  expect(styles).toContain(".mc-button");
  expect(example()).toContain("Upload");
  expect(example()).toContain("Run");
});
