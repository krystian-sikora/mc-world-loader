import {
  ensureUploadDir,
  isZipMagic,
  listZips,
  maxUploadBytes,
  saveZip,
  uploadDir,
} from "./storage";
import {
  currentJob,
  listWorldStatuses,
  runWorld,
  stopWorld,
  type WorldStatus,
} from "./world-server";
import { page } from "./page.ts";

const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST ?? "0.0.0.0";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function redirect(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: location },
  });
}

async function handleUpload(req: Request): Promise<Response> {
  const limit = maxUploadBytes();
  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > limit + 1024 * 1024) {
    return redirect(`/?error=${encodeURIComponent("File is too large")}`);
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return redirect(`/?error=${encodeURIComponent("Could not read upload")}`);
  }

  const file = form.get("world");
  if (!(file instanceof File) || file.size === 0) {
    return redirect(`/?error=${encodeURIComponent("Choose a zip file")}`);
  }

  if (!file.name.toLowerCase().endsWith(".zip")) {
    return redirect(`/?error=${encodeURIComponent("File must be a .zip")}`);
  }

  if (file.size > limit) {
    return redirect(`/?error=${encodeURIComponent("File is too large")}`);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isZipMagic(bytes)) {
    return redirect(`/?error=${encodeURIComponent("File is not a zip")}`);
  }

  const saved = await saveZip(file.name, bytes);
  return redirect(`/?ok=${encodeURIComponent(`Saved ${saved}`)}`);
}

async function readZipField(req: Request): Promise<string | null> {
  try {
    const form = await req.formData();
    const zip = form.get("zip");
    return typeof zip === "string" && zip !== "" ? zip : null;
  } catch {
    return null;
  }
}

await ensureUploadDir();

async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);

  if (req.method === "GET" && url.pathname === "/") {
    const worlds = await listWorldStatuses();
    return new Response(
      page({
        worlds,
        ok: url.searchParams.get("ok") ?? undefined,
        error: url.searchParams.get("error") ?? undefined,
      }),
      { headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }

  if (req.method === "GET" && url.pathname === "/status") {
    return Response.json({
      job: currentJob(),
      worlds: await listWorldStatuses(),
    });
  }

  if (req.method === "POST" && url.pathname === "/upload") {
    return handleUpload(req);
  }

  if (req.method === "POST" && url.pathname === "/run") {
    const zip = await readZipField(req);
    if (!zip) {
      return redirect(`/?error=${encodeURIComponent("Choose a zip to run")}`);
    }
    const files = await listZips();
    if (!files.includes(zip)) {
      return redirect(`/?error=${encodeURIComponent("Unknown zip")}`);
    }
    void runWorld(zip).catch((error) => {
      console.error(error instanceof Error ? error.message : "run failed");
    });
    return redirect(`/?ok=${encodeURIComponent(`Starting ${zip}`)}`);
  }

  if (req.method === "POST" && url.pathname === "/stop") {
    const zip = await readZipField(req);
    if (!zip) {
      return redirect(`/?error=${encodeURIComponent("Choose a zip to stop")}`);
    }
    try {
      await stopWorld(zip);
      return redirect(`/?ok=${encodeURIComponent(`Stopped ${zip}`)}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Stop failed";
      return redirect(`/?error=${encodeURIComponent(message)}`);
    }
  }

  return new Response("Not found", { status: 404 });
}

Bun.serve({
  port,
  hostname,
  maxRequestBodySize: maxUploadBytes() + 1024 * 1024,
  async fetch(req) {
    handleRequest(req);
  },
});

console.log(`Listening on http://${hostname}:${port}`);
console.log(`Saving zips to ${uploadDir}`);
