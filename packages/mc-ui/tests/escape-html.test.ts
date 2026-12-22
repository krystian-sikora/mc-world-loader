import { expect, test } from "bun:test";
import { escapeHtml } from "../src/escape-html.ts";

test("escapeHtml encodes markup characters", () => {
  expect(escapeHtml(`say <"hi">&'`)).toBe("say &lt;&quot;hi&quot;&gt;&amp;&#39;");
});
