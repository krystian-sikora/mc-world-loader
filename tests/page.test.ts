import { expect, test } from "bun:test";
import { page } from "../src/page";
import type { WorldStatus } from "../src/world-server";

const world: WorldStatus = {
  zip: `say <"hi">&`,
  serverName: "alpha",
  container: "minecraft-alpha",
  state: "running",
};

test("page escapes world names in text and form fields", () => {
  const html = page({ worlds: [world], job: {} });
  expect(html).toContain("say &lt;&quot;hi&quot;&gt;&amp;");
  expect(html).toContain('value="say &lt;&quot;hi&quot;&gt;&amp;"');
  expect(html).not.toContain("No worlds saved yet.");
  expect(html).toContain('action="/run"');
  expect(html).toContain('action="/stop"');
  expect(html).toContain("alpha");
  expect(html).toContain("running");
  expect(html).toContain("<style>");
});

test("page shows an empty-state line when nothing is saved", () => {
  const html = page({ worlds: [], job: {} });
  expect(html).toContain("No worlds saved yet.");
  expect(html).toContain("mc-message-info");
  expect(html).not.toContain("<ul");
});

test("an ok message wins over an error and the current job", () => {
  const html = page({
    worlds: [],
    ok: "Saved Cool.zip",
    error: "nope",
    job: { error: "Container minecraft-alpha is not managed by this app", message: "working" },
  });
  expect(html).toContain("Saved Cool.zip");
  expect(html).toContain("mc-message-ok");
  expect(html).not.toContain("Error:");
  expect(html).not.toContain("working");
});

test("errors are labelled and escaped", () => {
  const html = page({ worlds: [], error: "<b>bad</b>" });
  expect(html).toContain("Error: &lt;b&gt;bad&lt;/b&gt;");
  expect(html).toContain("mc-message-error");
  expect(html).not.toContain("<b>bad</b>");
});

test("a job error is shown when the query string has no status", () => {
  const html = page({
    worlds: [],
    job: { error: "Unknown zip" },
  });
  expect(html).toContain("Error: Unknown zip");
  expect(html).toContain("mc-message-error");
});

test("a job message is shown when there is no error", () => {
  const html = page({
    worlds: [],
    job: { message: "working" },
  });
  expect(html).toContain("working");
  expect(html).toContain("mc-message-info");
});
