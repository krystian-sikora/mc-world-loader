import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listWorlds } from "../src/registry";
import { volumeName } from "../src/names";
import { FakeDocker } from "./fake-docker";

const VELOCITY_TOML = `[servers]
hub = "hub:25565"

try = [
  "hub"
]
`;

const AUTOSTOPPER = `monitored_servers:
# Example:
`;

export const VELOCITY_ENABLED_YAML = `proxies:
  velocity:
    enabled: true
    online-mode: false
    secret: 'already'
`;

export const VELOCITY_DISABLED_YAML = `proxies:
  velocity:
    enabled: false
    online-mode: false
    secret: ''
`;

export const NO_VELOCITY_YAML = `proxies:
  bungee-cord:
    online-mode: true
`;

export type Fixture = {
  root: string;
  uploadDir: string;
  velocityToml: string;
  autostopperConfig: string;
  secretFile: string;
  docker: FakeDocker;
  reset: () => Promise<void>;
  cleanup: () => Promise<void>;
  enableHub: () => void;
};

export async function worldVolume(zip: string): Promise<string> {
  const world = (await listWorlds()).find((item) => item.zip === zip);
  if (!world) {
    throw new Error(`No world record for ${zip}`);
  }
  return volumeName(world.id);
}

export async function writePaperConfig(fixture: Fixture, zip: string, yaml: string): Promise<void> {
  const volume = await worldVolume(zip);
  fixture.docker.writeVolumeFile(volume, "config/paper-global.yml", yaml);
}

export async function createFixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "mc-world-loader-"));
  const uploadDir = join(root, "worlds");
  const velocityToml = join(root, "velocity.toml");
  const autostopperConfig = join(root, "autostopper.yml");
  const secretFile = join(root, "forwarding.secret");
  await mkdir(uploadDir, { recursive: true });
  const docker = await FakeDocker.listen(join(root, "docker.sock"));

  const fixture: Fixture = {
    root,
    uploadDir,
    velocityToml,
    autostopperConfig,
    secretFile,
    docker,
    reset: async () => {
      process.env.UPLOAD_DIR = uploadDir;
      process.env.DOCKER_SOCKET = docker.socketPath;
      delete process.env.LOADER_PLUGINS;
      delete process.env.MC_VERSION;
      delete process.env.MC_MEMORY;
      delete process.env.MC_PORT_START;
      delete process.env.MC_PORT_COUNT;
      delete process.env.MC_ADVERTISE_HOST;
      delete process.env.MINECRAFT_IMAGE;
      delete process.env.HUB_NETWORK;
      delete process.env.HUB_VELOCITY_TOML;
      delete process.env.HUB_AUTOSTOPPER_CONFIG;
      delete process.env.HUB_SECRET_FILE;
      delete process.env.HUB_PROXY_CONTAINER;
      docker.requests.length = 0;
      docker.containers.clear();
      docker.volumes.clear();
      docker.overrides.length = 0;
      docker.hold = null;
      docker.delayNextMs = 0;
      docker.beforeRequest = null;
      docker.addContainer("mc-proxy", { state: "running", logs: "" });
      await rm(uploadDir, { recursive: true, force: true });
      await rm(join(root, "state"), { recursive: true, force: true });
      await mkdir(uploadDir, { recursive: true });
      await writeFile(velocityToml, VELOCITY_TOML);
      await writeFile(autostopperConfig, AUTOSTOPPER);
      await writeFile(secretFile, "s'ecret\n");
    },
    enableHub: () => {
      process.env.LOADER_PLUGINS = "homelab-hub";
      process.env.HUB_NETWORK = "minecraft_test";
      process.env.HUB_VELOCITY_TOML = velocityToml;
      process.env.HUB_AUTOSTOPPER_CONFIG = autostopperConfig;
      process.env.HUB_SECRET_FILE = secretFile;
      process.env.HUB_PROXY_CONTAINER = "mc-proxy";
    },
    cleanup: async () => {
      await docker.stop();
      await rm(root, { recursive: true, force: true });
    },
  };

  await fixture.reset();
  return fixture;
}
