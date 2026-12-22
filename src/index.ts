import { catalogPage } from "mc-ui";
import {
  ensureUploadDir,
  isZipMagic,
  listZips,
  maxUploadBytes,
  saveZip,
  uploadDir,
} from "./storage";
import { listWorldStatuses, runWorld, stopWorld } from "./world-server";
import { loadPlugins } from "./plugins";
import { page } from "./page.ts";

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

export async function handleRequest(req: Request): Promise<Response> {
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

  if (req.method === "GET" && url.pathname === "/components") {
    return new Response(catalogPage(), {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  if (req.method === "GET" && url.pathname === "/status") {
    return Response.json({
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

export function startServer(options?: { port?: number; hostname?: string }) {
  const port = options?.port ?? Number(process.env.PORT ?? 3000);
  const hostname = options?.hostname ?? process.env.HOST ?? "0.0.0.0";
  return Bun.serve({
    port,
    hostname,
    maxRequestBodySize: maxUploadBytes() + 1024 * 1024,
    async fetch(req) {
      return handleRequest(req);
    },
  });
}

if (import.meta.main) {
  await ensureUploadDir();
  loadPlugins();
  const server = startServer();
  console.log(`Listening on http://${server.hostname}:${server.port}`);
  console.log(`Saving zips to ${uploadDir()}`);
}
