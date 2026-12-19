import http from "node:http";

const SOCKET = process.env.DOCKER_SOCKET ?? "/var/run/docker.sock";
export const LOADER_LABEL = "mc-world-loader";

export type ContainerInfo = {
  Id: string;
  Names: string[];
  State: string;
  Status: string;
  Labels: Record<string, string>;
};

type DockerResponse = {
  status: number;
  body: string;
};

function dockerRequest(
  method: string,
  path: string,
  body?: unknown,
): Promise<DockerResponse> {
  const payload = body === undefined ? undefined : JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        socketPath: SOCKET,
        path,
        method,
        headers: payload
          ? {
              "Content-Type": "application/json",
              "Content-Length": Buffer.byteLength(payload),
            }
          : undefined,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(chunk as Buffer));
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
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

async function dockerJson<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await dockerRequest(method, path, body);
  if (res.status >= 400) {
    throw new Error(`Docker ${method} ${path} failed: ${res.status} ${res.body}`);
  }
  if (res.body === "") {
    return undefined as T;
  }
  return JSON.parse(res.body) as T;
}

export async function inspectContainer(
  name: string,
): Promise<ContainerInfo | null> {
  const res = await dockerRequest("GET", `/containers/${encodeURIComponent(name)}/json`);
  if (res.status === 404) {
    return null;
  }
  if (res.status >= 400) {
    throw new Error(`Docker inspect ${name} failed: ${res.status} ${res.body}`);
  }
  const data = JSON.parse(res.body) as {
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
  const filters = encodeURIComponent(
    JSON.stringify({ label: [`${LOADER_LABEL}=1`] }),
  );
  return dockerJson<ContainerInfo[]>(
    "GET",
    `/containers/json?all=1&filters=${filters}`,
  );
}

export async function createContainer(options: {
  name: string;
  image: string;
  env: string[];
  binds: string[];
  network: string;
  alias: string;
  labels: Record<string, string>;
}): Promise<void> {
  await dockerJson("POST", `/containers/create?name=${encodeURIComponent(options.name)}`, {
    Image: options.image,
    Env: options.env,
    Labels: options.labels,
    HostConfig: {
      Binds: options.binds,
      RestartPolicy: { Name: "no" },
      NetworkMode: options.network,
    },
    NetworkingConfig: {
      EndpointsConfig: {
        [options.network]: {
          Aliases: [options.alias],
        },
      },
    },
  });
}

export async function startContainer(name: string): Promise<void> {
  const res = await dockerRequest(
    "POST",
    `/containers/${encodeURIComponent(name)}/start`,
  );
  if (res.status === 304 || res.status === 204 || res.status === 200) {
    return;
  }
  throw new Error(`Docker start ${name} failed: ${res.status} ${res.body}`);
}

export async function stopContainer(name: string): Promise<void> {
  const res = await dockerRequest(
    "POST",
    `/containers/${encodeURIComponent(name)}/stop?t=60`,
  );
  if (res.status === 304 || res.status === 204 || res.status === 200) {
    return;
  }
  if (res.status === 404) {
    return;
  }
  throw new Error(`Docker stop ${name} failed: ${res.status} ${res.body}`);
}

export async function restartContainer(name: string): Promise<void> {
  const res = await dockerRequest(
    "POST",
    `/containers/${encodeURIComponent(name)}/restart?t=20`,
  );
  if (res.status === 204 || res.status === 200) {
    return;
  }
  throw new Error(`Docker restart ${name} failed: ${res.status} ${res.body}`);
}

export async function containerLogs(name: string): Promise<string> {
  const res = await dockerRequest(
    "GET",
    `/containers/${encodeURIComponent(name)}/logs?stdout=1&stderr=1&tail=200`,
  );
  if (res.status >= 400) {
    throw new Error(`Docker logs ${name} failed: ${res.status} ${res.body}`);
  }
  return res.body;
}

export function isOwnedLoaderContainer(info: ContainerInfo | null): boolean {
  return info?.Labels[LOADER_LABEL] === "1";
}
