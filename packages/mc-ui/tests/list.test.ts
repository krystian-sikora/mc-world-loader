import { expect, test } from "bun:test";
import { button } from "../src/components/button.ts";
import { example, list, listItem, row, rowText, styles, title } from "../src/components/list.ts";

test("list helpers render escaped rows", () => {
  const html = list([listItem(row(rowText(`say <"hi">&`) + button({ label: "Run" })))]);
  expect(html).toContain('class="mc-list"');
  expect(html).toContain("say &lt;&quot;hi&quot;&gt;&amp;");
  expect(html).toContain("Run");
});

test("list catalog sample uses the component title and styles", () => {
  expect(title).toBe("List");
  expect(styles).toContain(".mc-list");
  expect(example()).toContain("Cool.zip");
  expect(example()).toContain("Run");
});
