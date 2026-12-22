import { expect, test } from "bun:test";
import { page } from "../src/page";
import type { WorldStatus } from "../src/world-server";

const world: WorldStatus = {
  zip: `say <"hi">&`,
  id: "id-1",
  serverName: "alpha",
  container: "minecraft-alpha",
  state: "running",
  directPort: 25565,
  address: "play.example.test:25565",
};

test("page escapes world names and shows a direct address and forms", () => {
  const html = page({ worlds: [world], job: {} });
  expect(html).toContain("say &lt;&quot;hi&quot;&gt;&amp;");
  expect(html).toContain('value="say &lt;&quot;hi&quot;&gt;&amp;"');
  expect(html).not.toContain("No worlds saved yet.");
  expect(html).toContain('action="/run"');
  expect(html).toContain('action="/stop"');
  expect(html).toContain("play.example.test:25565");
  expect(html).toContain("<style>");
});

test("page shows per-world job errors and connection details", () => {
  const html = page({
    worlds: [
      {
        ...world,
        address: undefined,
        directPort: undefined,
        job: { zip: world.zip, action: "run", error: "<boom>" },
      },
    ],
  });
  expect(html).toContain("Error: &lt;boom&gt;");
  expect(html).toContain("mc-message-error");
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
    job: {
      zip: "a",
      error: "Container minecraft-alpha is not managed by this app",
      message: "working",
    },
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

test("job states supply messages and errors when there is no query status", () => {
  expect(page({ worlds: [], job: { zip: "a", error: "Unknown zip" } })).toContain(
    "Error: Unknown zip",
  );
  const message = page({
    worlds: [{ ...world, job: { zip: world.zip, message: "running first boot" } }],
  });
  expect(message).toContain("running first boot");
  expect(message).toContain("mc-message-info");
  expect(page({ worlds: [] })).toContain("mc-message-info");
});
