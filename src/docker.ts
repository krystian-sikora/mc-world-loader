import http from "node:http";

export const LOADER_LABEL = "mc-world-loader";

function dockerSocket(): string {
  return process.env.DOCKER_SOCKET ?? "/var/run/docker.sock";
}

export type ContainerInfo = {
  Id: string;
  Names: string[];
  State: string;
  Status: string;
  Labels: Record<string, string>;
};

export type Mount = {
  source: string;
  target: string;
};

type DockerResponse = {
  status: number;
  body: Uint8Array;
};

function dockerRequest(
  method: string,
  path: string,
  body?: string | Uint8Array,
  contentType?: string,
): Promise<DockerResponse> {
  const payload =
    body === undefined
      ? undefined
      : typeof body === "string"
        ? Buffer.from(body)
        : Buffer.from(body);

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        socketPath: dockerSocket(),
        path,
        method,
        headers: payload
          ? {
              "Content-Type": contentType ?? "application/json",
              "Content-Length": payload.byteLength,
            }
          : undefined,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(chunk as Buffer));
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            body: new Uint8Array(Buffer.concat(chunks)),
          });
        });
      },
    );
    req.on("error", reject);
    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

function decode(body: Uint8Array): string {
  return new TextDecoder().decode(body);
}

async function dockerJson<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await dockerRequest(
    method,
    path,
    body === undefined ? undefined : JSON.stringify(body),
  );
  if (res.status >= 400) {
    throw new Error(`Docker ${method} ${path} failed: ${res.status} ${decode(res.body)}`);
  }
  if (res.body.byteLength === 0) {
    return undefined as T;
  }
  return JSON.parse(decode(res.body)) as T;
}

export async function inspectContainer(name: string): Promise<ContainerInfo | null> {
  const res = await dockerRequest("GET", `/containers/${encodeURIComponent(name)}/json`);
  if (res.status === 404) {
    return null;
  }
  if (res.status >= 400) {
    throw new Error(`Docker inspect ${name} failed: ${res.status} ${decode(res.body)}`);
  }
  const data = JSON.parse(decode(res.body)) as {
    Id: string;
    Name: string;
    State: { Status: string };
    Config: { Labels?: Record<string, string> };
  };
  return {
    Id: data.Id,
    Names: [data.Name],
    State: data.State.Status,
    Status: data.State.Status,
    Labels: data.Config.Labels ?? {},
  };
}

export async function listLoaderContainers(): Promise<ContainerInfo[]> {
  const filters = encodeURIComponent(JSON.stringify({ label: [`${LOADER_LABEL}=1`] }));
  return dockerJson<ContainerInfo[]>("GET", `/containers/json?all=1&filters=${filters}`);
}

export async function publishedHostPorts(): Promise<Set<number>> {
  const containers = await dockerJson<Array<{ Ports?: Array<{ PublicPort?: number }> }>>(
    "GET",
    "/containers/json?all=1",
  );
  const ports = new Set<number>();
  for (const container of containers ?? []) {
    for (const port of container.Ports ?? []) {
      if (port.PublicPort !== undefined) {
        ports.add(port.PublicPort);
      }
    }
  }
  return ports;
}

export async function createContainer(options: {
  name: string;
  image: string;
  env: string[];
  mounts: Mount[];
  network?: string;
  alias?: string;
  labels: Record<string, string>;
  portBindings?: Record<string, Array<{ HostIp?: string; HostPort: string }>>;
}): Promise<void> {
  const exposed =
    options.portBindings && Object.keys(options.portBindings).length > 0
      ? Object.fromEntries(Object.keys(options.portBindings).map((port) => [port, {}]))
      : undefined;
  await dockerJson("POST", `/containers/create?name=${encodeURIComponent(options.name)}`, {
    Image: options.image,
    Env: options.env,
    Labels: options.labels,
    ...(exposed ? { ExposedPorts: exposed } : {}),
    HostConfig: {
      Mounts: options.mounts.map((mount) => ({
        Type: "volume",
        Source: mount.source,
        Target: mount.target,
      })),
      RestartPolicy: { Name: "no" },
      ...(options.portBindings ? { PortBindings: options.portBindings } : {}),
      ...(options.network ? { NetworkMode: options.network } : {}),
    },
    ...(options.network
      ? {
          NetworkingConfig: {
            EndpointsConfig: {
              [options.network]: {
                Aliases: [options.alias ?? options.name],
              },
            },
          },
        }
      : {}),
  });
}

export async function removeContainer(name: string): Promise<void> {
  const res = await dockerRequest("DELETE", `/containers/${encodeURIComponent(name)}?force=1`);
  if (res.status === 204 || res.status === 200 || res.status === 404) {
    return;
  }
  throw new Error(`Docker remove ${name} failed: ${res.status} ${decode(res.body)}`);
}

export async function startContainer(name: string): Promise<void> {
  const res = await dockerRequest("POST", `/containers/${encodeURIComponent(name)}/start`);
  if (res.status === 304 || res.status === 204 || res.status === 200) {
    return;
  }
  throw new Error(`Docker start ${name} failed: ${res.status} ${decode(res.body)}`);
}

export async function stopContainer(name: string): Promise<void> {
  const res = await dockerRequest("POST", `/containers/${encodeURIComponent(name)}/stop?t=60`);
  if (res.status === 304 || res.status === 204 || res.status === 200) {
    return;
  }
  if (res.status === 404) {
    return;
  }
  throw new Error(`Docker stop ${name} failed: ${res.status} ${decode(res.body)}`);
}

export async function restartContainer(name: string): Promise<void> {
  const res = await dockerRequest("POST", `/containers/${encodeURIComponent(name)}/restart?t=20`);
  if (res.status === 204 || res.status === 200) {
    return;
  }
  throw new Error(`Docker restart ${name} failed: ${res.status} ${decode(res.body)}`);
}

export async function containerLogs(name: string): Promise<string> {
  const res = await dockerRequest(
    "GET",
    `/containers/${encodeURIComponent(name)}/logs?stdout=1&stderr=1&tail=200`,
  );
  if (res.status >= 400) {
    throw new Error(`Docker logs ${name} failed: ${res.status} ${decode(res.body)}`);
  }
  return decode(res.body);
}

export async function getContainerArchive(name: string, path: string): Promise<Uint8Array | null> {
  const res = await dockerRequest(
    "GET",
    `/containers/${encodeURIComponent(name)}/archive?path=${encodeURIComponent(path)}`,
  );
  if (res.status === 404) {
    return null;
  }
  if (res.status >= 400) {
    throw new Error(
      `Docker archive read ${name}:${path} failed: ${res.status} ${decode(res.body)}`,
    );
  }
  return res.body;
}

export async function putContainerArchive(
  name: string,
  path: string,
  archive: Uint8Array,
): Promise<void> {
  const res = await dockerRequest(
    "PUT",
    `/containers/${encodeURIComponent(name)}/archive?path=${encodeURIComponent(path)}`,
    archive,
    "application/x-tar",
  );
  if (res.status >= 400) {
    throw new Error(
      `Docker archive write ${name}:${path} failed: ${res.status} ${decode(res.body)}`,
    );
  }
}

export function isOwnedLoaderContainer(info: ContainerInfo | null): boolean {
  return info?.Labels[LOADER_LABEL] === "1";
}
