import { expect, test } from "bun:test";
import { example, paragraph, styles, title } from "../src/components/message.ts";

test("paragraph escapes text and applies tones", () => {
  expect(paragraph("Saved Cool.zip", { tone: "ok" })).toContain("mc-message-ok");
  expect(paragraph("Error: nope", { tone: "error" })).toContain("Error: nope");
  expect(paragraph("working")).toContain("mc-message-info");
  expect(paragraph("<b>bad</b>")).toContain("&lt;b&gt;bad&lt;/b&gt;");
});

test("message catalog sample uses the component title and styles", () => {
  expect(title).toBe("Message");
  expect(styles).toContain(".mc-message");
  expect(example()).toContain("Saved Cool.zip");
  expect(example()).toContain("Error: Unknown zip");
});
