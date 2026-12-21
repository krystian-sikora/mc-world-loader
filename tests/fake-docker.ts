import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { unlink } from "node:fs/promises";

export type FakeContainer = {
  state: string;
  labels: Record<string, string>;
  logs: string;
};

export type RecordedRequest = {
  method: string;
  path: string;
  body: string;
};

export type DockerOverride = {
  method: string;
  pathname: string;
  status: number;
  body?: string;
};

export class FakeDocker {
  readonly requests: RecordedRequest[] = [];
  readonly containers = new Map<string, FakeContainer>();
  readonly overrides: DockerOverride[] = [];
  hold: Promise<void> | null = null;
  delayNextMs = 0;
  beforeRequest: ((method: string, pathname: string) => Promise<void> | void) | null = null;
  private readonly server: Server;

  private constructor(
    readonly socketPath: string,
    server: Server,
  ) {
    this.server = server;
  }

  static async listen(socketPath: string): Promise<FakeDocker> {
    await unlink(socketPath).catch(() => undefined);
    const server = createServer();
    const fake = new FakeDocker(socketPath, server);
    server.on("request", (req, res) => {
      void fake.handle(req, res).catch((error: unknown) => {
        res.statusCode = 500;
        res.end(error instanceof Error ? error.message : "fake docker failed");
      });
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(socketPath, () => resolve());
    });
    return fake;
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.server.close((error) => (error ? reject(error) : resolve()));
    });
    await unlink(this.socketPath).catch(() => undefined);
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = await readBody(req);
    const path = req.url ?? "/";
    this.requests.push({ method: req.method ?? "GET", path, body });
    if (this.delayNextMs > 0) {
      const wait = this.delayNextMs;
      this.delayNextMs = 0;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    if (this.hold) {
      await this.hold;
    }

    const url = new URL(path, "http://localhost");
    const pathname = decodeURIComponent(url.pathname);
    if (this.beforeRequest) {
      await this.beforeRequest(req.method ?? "GET", pathname);
    }
    const override = this.overrides.find(
      (item) => item.method === req.method && item.pathname === pathname,
    );
    if (override) {
      send(res, override.status, override.body ?? "");
      return;
    }

    const parts = pathname.split("/").filter(Boolean);
    if (parts[0] !== "containers") {
      send(res, 404, "unknown docker path");
      return;
    }

    if (req.method === "GET" && parts[1] === "json") {
      const wanted = labelFilters(url);
      const list = [...this.containers.entries()]
        .filter(([, container]) =>
          wanted.every((label) => {
            const splitAt = label.indexOf("=");
            const key = splitAt === -1 ? label : label.slice(0, splitAt);
            const value = splitAt === -1 ? undefined : label.slice(splitAt + 1);
            return value === undefined
              ? container.labels[key] !== undefined
              : container.labels[key] === value;
          }),
        )
        .map(([name, container]) => ({
          Id: name,
          Names: [`/${name}`],
          State: container.state,
          Status: container.state,
          Labels: container.labels,
        }));
      send(res, 200, JSON.stringify(list));
      return;
    }

    if (req.method === "POST" && parts[1] === "create") {
      const name = url.searchParams.get("name") ?? "";
      const parsed = body === "" ? {} : (JSON.parse(body) as { Labels?: Record<string, string> });
      this.containers.set(name, {
        state: "created",
        labels: parsed.Labels ?? {},
        logs: "Done (1.0s)!",
      });
      send(res, 201, JSON.stringify({ Id: name }));
      return;
    }

    const name = parts[1] ?? "";
    const action = parts[2] ?? "";
    const container = this.containers.get(name);

    if (req.method === "GET" && action === "json") {
      if (!container) {
        send(res, 404, JSON.stringify({ message: "No such container" }));
        return;
      }
      send(
        res,
        200,
        JSON.stringify({
          Id: name,
          Name: `/${name}`,
          State: { Status: container.state },
          Config: { Labels: container.labels },
        }),
      );
      return;
    }

    if (req.method === "GET" && action === "logs") {
      if (!container) {
        send(res, 404, "no such container");
        return;
      }
      send(res, 200, container.logs);
      return;
    }

    if (
      req.method === "POST" &&
      (action === "start" || action === "stop" || action === "restart")
    ) {
      if (!container) {
        send(res, 404, "no such container");
        return;
      }
      container.state = action === "stop" ? "exited" : "running";
      send(res, 204, "");
      return;
    }

    send(res, 404, "unhandled docker request");
  }
}

function labelFilters(url: URL): string[] {
  const raw = url.searchParams.get("filters");
  if (!raw) {
    return [];
  }
  const parsed = JSON.parse(raw) as { label?: string[] };
  return parsed.label ?? [];
}

function send(res: ServerResponse, status: number, body: string): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(body);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
