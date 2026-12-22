import { expect, test } from "bun:test";
import { styles } from "../src/theme.ts";

test("page spacing stays inside the body so margins cannot stretch html", () => {
  expect(styles).toContain("padding: 2rem 0;");
  expect(styles).toContain("margin-inline: auto;");
  expect(styles).not.toContain("margin: 2rem auto;");
});
