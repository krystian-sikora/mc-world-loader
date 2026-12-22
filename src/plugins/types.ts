export type WorldRef = {
  id: string;
  zip: string;
  serverName: string;
  containerName: string;
  directPort?: number;
};

export type DeploymentChanges = {
  env?: Record<string, string>;
  labels?: Record<string, string>;
  network?: string;
  publishHostPort?: boolean;
};

export type ServerOps = {
  readFile(relativePath: string): Promise<string | null>;
  writeFile(relativePath: string, contents: string): Promise<void>;
  waitForFile(relativePath: string, timeoutMs: number): Promise<void>;
  start(): Promise<void>;
  stop(): Promise<void>;
  waitUntilReady(): Promise<void>;
};

export type LoaderPlugin = {
  name: string;
  configure(world: WorldRef): DeploymentChanges | Promise<DeploymentChanges>;
  prepare?(world: WorldRef, ops: ServerOps): Promise<void>;
};
