import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LOADER_LABEL } from "../src/docker";
import { startServer } from "../src/index";
import { createFixture, type Fixture } from "./fixture";

let fx: Fixture;
let server: ReturnType<typeof startServer>;
let base: string;

beforeAll(async () => {
  fx = await createFixture();
  server = startServer({ port: 0, hostname: "127.0.0.1" });
  base = `http://127.0.0.1:${server.port}`;
});

afterAll(async () => {
  server.stop(true);
  await fx.cleanup();
});

beforeEach(async () => {
  await fx.reset();
});

const pk = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);

function locationOf(response: Response): string {
  return decodeURIComponent(response.headers.get("location") ?? "");
}

async function postForm(path: string, fields: Record<string, string | File>): Promise<Response> {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    form.set(key, value);
  }
  return fetch(`${base}${path}`, { method: "POST", body: form, redirect: "manual" });
}

async function waitForJob(zip: string, message: string): Promise<void> {
  const deadline = Date.now() + 3000;
  let last: unknown;
  while (Date.now() < deadline) {
    const response = await fetch(`${base}/status`);
    const body = (await response.json()) as {
      worlds: Array<{ zip: string; job?: { message?: string; error?: string } }>;
    };
    last = body.worlds.find((world) => world.zip === zip)?.job;
    const job = last as { message?: string; error?: string } | undefined;
    if (job?.error) {
      throw new Error(job.error);
    }
    if (job?.message === message) {
      return;
    }
    await Bun.sleep(10);
  }
  throw new Error(`timed out waiting for ${message}; job was ${JSON.stringify(last)}`);
}

test("GET / returns the upload page", async () => {
  const response = await fetch(`${base}/`);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/html");
  const html = await response.text();
  expect(html).toContain("Minecraft world upload");
  expect(html).toContain("No worlds saved yet.");
});

test("GET /components returns the mc-ui catalog", async () => {
  const response = await fetch(`${base}/components`);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/html");
  const html = await response.text();
  expect(html).toContain("mc-ui components");
  expect(html).toContain("Button");
  expect(html).toContain("<style>");
});

test("status and error query values are rendered into the page", async () => {
  const ok = await fetch(`${base}/?ok=${encodeURIComponent("Saved Cool.zip")}`);
  expect(await ok.text()).toContain("Saved Cool.zip");

  const error = await fetch(`${base}/?error=${encodeURIComponent("<script>")}`);
  const html = await error.text();
  expect(html).toContain("Error: &lt;script&gt;");
  expect(html).not.toContain("<script>");
});

test("GET /status reports the job and saved worlds", async () => {
  await writeFile(join(fx.uploadDir, "100-Alpha.zip"), "zip");
  const response = await fetch(`${base}/status`);
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    worlds: Array<{ zip: string; serverName: string; state: string; id: string }>;
  };
  expect(body.worlds).toHaveLength(1);
  expect(body.worlds[0]).toMatchObject({
    zip: "100-Alpha.zip",
    serverName: "alpha",
    container: "minecraft-alpha",
    state: "missing",
  });
  expect(body.worlds[0].id).toMatch(/^[0-9a-f-]{36}$/);
});

test("a zip upload is saved and then listed", async () => {
  const response = await postForm("/upload", {
    world: new File([pk], "Cool.zip", { type: "application/zip" }),
  });
  expect(response.status).toBe(303);
  expect(locationOf(response)).toMatch(/^\/\?ok=Saved \d+-Cool\.zip$/);

  const page = await fetch(new URL(response.headers.get("location") ?? "/", base));
  const html = await page.text();
  expect(html).toContain("Cool.zip");
  expect(html).toContain("cool");
  expect(html).toContain("missing");
});

test("upload rejects files that are not a zip", async () => {
  const missing = await postForm("/upload", {});
  expect(locationOf(missing)).toBe("/?error=Choose a zip file");

  const text = await postForm("/upload", {
    world: new File([pk], "notes.txt", { type: "text/plain" }),
  });
  expect(locationOf(text)).toBe("/?error=File must be a .zip");

  const empty = await postForm("/upload", { world: new File([], "empty.zip") });
  expect(locationOf(empty)).toBe("/?error=Choose a zip file");

  const fake = await postForm("/upload", {
    world: new File([new TextEncoder().encode("hello")], "world.zip"),
  });
  expect(locationOf(fake)).toBe("/?error=File is not a zip");
});

test("upload rejects a file over the size limit", async () => {
  process.env.MAX_UPLOAD_BYTES = "8";
  const response = await postForm("/upload", {
    world: new File([new Uint8Array(9)], "big.zip"),
  });
  expect(locationOf(response)).toBe("/?error=File is too large");
});

test("upload rejects a body over the declared limit before reading it", async () => {
  process.env.MAX_UPLOAD_BYTES = "1";
  const response = await fetch(`${base}/upload`, {
    method: "POST",
    body: new Uint8Array(1024 * 1024 + 2),
    redirect: "manual",
  });
  expect(response.status).toBe(303);
  expect(locationOf(response)).toBe("/?error=File is too large");
});

test("an unreadable upload form redirects to an error", async () => {
  const response = await fetch(`${base}/upload`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
    redirect: "manual",
  });
  expect(locationOf(response)).toBe("/?error=Could not read upload");
});

test("unknown routes return 404", async () => {
  const response = await fetch(`${base}/missing`);
  expect(response.status).toBe(404);
  expect(await response.text()).toBe("Not found");
});

test("run and stop require a known saved zip", async () => {
  const missingRun = await postForm("/run", {});
  expect(locationOf(missingRun)).toBe("/?error=Choose a zip to run");

  const unknownRun = await postForm("/run", { zip: "missing.zip" });
  expect(locationOf(unknownRun)).toBe("/?error=Unknown zip");

  const unreadable = await fetch(`${base}/run`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{",
    redirect: "manual",
  });
  expect(locationOf(unreadable)).toBe("/?error=Choose a zip to run");

  const missingStop = await postForm("/stop", {});
  expect(locationOf(missingStop)).toBe("/?error=Choose a zip to stop");

  const unknownStop = await postForm("/stop", { zip: "missing.zip" });
  expect(locationOf(unknownStop)).toBe("/?error=Unknown zip");
});

test("run answers before the world is ready", async () => {
  await writeFile(join(fx.uploadDir, "100-Alpha.zip"), "zip");
  fx.docker.delayNextMs = 400;

  const started = Date.now();
  const response = await postForm("/run", { zip: "100-Alpha.zip" });
  expect(Date.now() - started).toBeLessThan(300);
  expect(response.status).toBe(303);
  expect(locationOf(response)).toBe("/?ok=Starting 100-Alpha.zip");
  const startedStatus = (await (await fetch(`${base}/status`)).json()) as {
    worlds: Array<{ zip: string; job?: { message?: string } }>;
  };
  expect(startedStatus.worlds[0]?.job?.message).not.toBe("run finished");

  await waitForJob("100-Alpha.zip", "run finished");
  expect(fx.docker.containers.get("minecraft-alpha")?.state).toBe("running");
});

test("a failed run is logged after the redirect", async () => {
  await writeFile(join(fx.uploadDir, "100-Alpha.zip"), "zip");
  fx.docker.containers.set("minecraft-alpha", { state: "running", labels: {}, logs: "" });
  const errors: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => {
    errors.push(args);
  };
  try {
    const response = await postForm("/run", { zip: "100-Alpha.zip" });
    expect(locationOf(response)).toBe("/?ok=Starting 100-Alpha.zip");
    const deadline = Date.now() + 1000;
    while (errors.length === 0 && Date.now() < deadline) {
      await Bun.sleep(10);
    }
    expect(errors).toEqual([["Container minecraft-alpha exists and is not managed by this app"]]);
  } finally {
    console.error = original;
  }
});

test("stop halts an owned world and reports a foreign container", async () => {
  await writeFile(join(fx.uploadDir, "100-Alpha.zip"), "zip");
  fx.docker.containers.set("minecraft-alpha", {
    state: "running",
    labels: { [LOADER_LABEL]: "1" },
    logs: "Done (1.0s)!",
  });

  const stopped = await postForm("/stop", { zip: "100-Alpha.zip" });
  expect(stopped.status).toBe(303);
  expect(locationOf(stopped)).toBe("/?ok=Stopped 100-Alpha.zip");
  expect(fx.docker.containers.get("minecraft-alpha")?.state).toBe("exited");

  fx.docker.containers.set("minecraft-alpha", { state: "running", labels: {}, logs: "" });
  const foreign = await postForm("/stop", { zip: "100-Alpha.zip" });
  expect(locationOf(foreign)).toBe("/?error=Container minecraft-alpha is not managed by this app");
});

test("the process entrypoint serves the page", async () => {
  const proc = Bun.spawn(["bun", "src/index.ts"], {
    env: { ...process.env, HOST: "127.0.0.1", PORT: "0" },
    stdout: "pipe",
    stderr: "pipe",
  });
  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder();
  let output = "";
  const deadline = Date.now() + 4000;
  try {
    while (Date.now() < deadline && !/Listening on http:\/\/127\.0\.0\.1:\d+/.test(output)) {
      const chunk = await Promise.race([
        reader.read(),
        Bun.sleep(deadline - Date.now()).then(() => "timeout" as const),
      ]);
      if (chunk === "timeout" || chunk.done) {
        break;
      }
      output += decoder.decode(chunk.value);
    }
    const match = output.match(/Listening on http:\/\/127\.0\.0\.1:(\d+)/);
    if (!match) {
      const stderr = await new Response(proc.stderr).text();
      throw new Error(`server did not listen\nstdout:${output}\nstderr:${stderr}`);
    }
    const response = await fetch(`http://127.0.0.1:${match[1]}/`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("Minecraft world upload");
  } finally {
    reader.releaseLock();
    proc.kill();
    await proc.exited;
  }
});
