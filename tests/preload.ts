import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Keep every test away from the live upload dir and Docker socket.
const root = mkdtempSync(join(tmpdir(), "mc-world-loader-preload-"));
process.env.UPLOAD_DIR = join(root, "worlds");
process.env.DOCKER_SOCKET = join(root, "docker.sock");
delete process.env.LOADER_PLUGINS;
