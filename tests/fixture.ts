import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  minigamesDir: string;
  hostMinigamesDir: string;
  velocityToml: string;
  autostopperConfig: string;
  secretFile: string;
  docker: FakeDocker;
  reset: () => Promise<void>;
  cleanup: () => Promise<void>;
};

export async function writePaperConfig(
  fixture: Fixture,
  serverName: string,
  yaml: string,
): Promise<void> {
  const dir = join(fixture.minigamesDir, serverName, "data", "config");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "paper-global.yml"), yaml);
}

export async function createFixture(): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "mc-world-loader-"));
  const uploadDir = join(root, "worlds");
  const minigamesDir = join(root, "minigames");
  const hostMinigamesDir = join(root, "host-minigames");
  const velocityToml = join(root, "velocity.toml");
  const autostopperConfig = join(root, "autostopper.yml");
  const secretFile = join(root, "forwarding.secret");
  await mkdir(uploadDir, { recursive: true });
  const docker = await FakeDocker.listen(join(root, "docker.sock"));

  const fixture: Fixture = {
    root,
    uploadDir,
    minigamesDir,
    hostMinigamesDir,
    velocityToml,
    autostopperConfig,
    secretFile,
    docker,
    reset: async () => {
      process.env.UPLOAD_DIR = uploadDir;
      process.env.MINIGAMES_DIR = minigamesDir;
      process.env.HOST_MINIGAMES_DIR = hostMinigamesDir;
      process.env.HOST_UPLOAD_DIR = uploadDir;
      process.env.VELOCITY_TOML = velocityToml;
      process.env.AUTOSTOPPER_CONFIG = autostopperConfig;
      process.env.VELOCITY_SECRET_FILE = secretFile;
      process.env.MC_RCON_PASSWORD = "test-rcon";
      process.env.PROXY_CONTAINER = "mc-proxy";
      process.env.MINECRAFT_NETWORK = "minecraft_test";
      process.env.MINIGAME_VERSION = "26.3";
      process.env.MINIGAME_MEMORY = "1280M";
      process.env.DOCKER_SOCKET = docker.socketPath;
      delete process.env.MINECRAFT_IMAGE;
      docker.requests.length = 0;
      docker.containers.clear();
      docker.overrides.length = 0;
      docker.hold = null;
      docker.delayNextMs = 0;
      docker.beforeRequest = null;
      docker.containers.set("mc-proxy", { state: "running", labels: {}, logs: "" });
      await rm(uploadDir, { recursive: true, force: true });
      await rm(minigamesDir, { recursive: true, force: true });
      await mkdir(uploadDir, { recursive: true });
      await writeFile(velocityToml, VELOCITY_TOML);
      await writeFile(autostopperConfig, AUTOSTOPPER);
      await writeFile(secretFile, "s'ecret\n");
    },
    cleanup: async () => {
      await docker.stop();
      await rm(root, { recursive: true, force: true });
    },
  };

  await fixture.reset();
  return fixture;
}
