import { expect, test } from "bun:test";
import { htmlDocument } from "../src/document.ts";
import { styles } from "../src/styles.ts";

test("htmlDocument inlines the stylesheet and escapes the title", () => {
  const html = htmlDocument({ title: `World <upload>`, body: "<p>Body</p>" });
  expect(html).toContain("<title>World &lt;upload&gt;</title>");
  expect(html).toContain(`<style>${styles}</style>`);
  expect(html).toContain("<p>Body</p>");
  expect(html).toContain('class="mc-page"');
});
