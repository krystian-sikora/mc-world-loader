import { readFile } from "node:fs/promises";
import type { DeploymentChanges, LoaderPlugin, ServerOps, WorldRef } from "../types";
import { registerHubServer } from "./hub";

const PAPER_CONFIG = "config/paper-global.yml";
const BOOT_TIMEOUT_MS = 8 * 60 * 1000;

function velocityEnabled(yaml: string): boolean {
  return /velocity:\n(?:    .*\n)*?    enabled:\s*true/.test(yaml);
}

function enableVelocity(yaml: string, secret: string): string {
  const block = [
    "  velocity:",
    "    enabled: true",
    "    online-mode: false",
    `    secret: '${secret.replaceAll("'", "''")}'`,
    "",
  ].join("\n");

  if (/^  velocity:\n(?:    .*\n)*/m.test(yaml)) {
    return yaml.replace(/^  velocity:\n(?:    .*\n)*/m, block);
  }
  throw new Error("paper-global.yml is missing a velocity section");
}

function hubNetwork(): string {
  return process.env.HUB_NETWORK ?? "minecraft_default";
}

function secretFile(): string {
  return process.env.HUB_SECRET_FILE ?? "/run/secrets/forwarding.secret";
}

async function ensureForwarding(server: WorldRef, ops: ServerOps): Promise<void> {
  const current = await ops.readFile(PAPER_CONFIG);
  if (current !== null && velocityEnabled(current)) {
    return;
  }

  await ops.start();
  await ops.waitForFile(PAPER_CONFIG, BOOT_TIMEOUT_MS);
  await ops.waitUntilReady();
  await ops.stop();

  const yaml = await ops.readFile(PAPER_CONFIG);
  if (yaml === null) {
    throw new Error(`Timed out waiting for ${server.containerName} ${PAPER_CONFIG}`);
  }
  const secret = (await readFile(secretFile(), "utf8")).trim();
  await ops.writeFile(PAPER_CONFIG, enableVelocity(yaml, secret));
}

export const homelabHub: LoaderPlugin = {
  name: "homelab-hub",

  configure(): DeploymentChanges {
    return {
      env: { ONLINE_MODE: "false" },
      network: hubNetwork(),
      publishHostPort: false,
    };
  },

  async prepare(server, ops): Promise<void> {
    await ensureForwarding(server, ops);
    await registerHubServer(server.serverName);
  },
};
