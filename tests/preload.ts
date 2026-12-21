import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Keep every test away from the live upload dir, Docker socket, and hub files.
const root = mkdtempSync(join(tmpdir(), "mc-world-loader-preload-"));
process.env.UPLOAD_DIR = join(root, "worlds");
process.env.DOCKER_SOCKET = join(root, "docker.sock");
process.env.VELOCITY_TOML = join(root, "velocity.toml");
process.env.AUTOSTOPPER_CONFIG = join(root, "autostopper.yml");
process.env.VELOCITY_SECRET_FILE = join(root, "forwarding.secret");
process.env.MINIGAMES_DIR = join(root, "minigames");
process.env.HOST_MINIGAMES_DIR = join(root, "host-minigames");
process.env.HOST_UPLOAD_DIR = join(root, "worlds");
process.env.MC_RCON_PASSWORD = "test-rcon";
process.env.PROXY_CONTAINER = "mc-proxy";
process.env.MINECRAFT_NETWORK = "minecraft_test";
