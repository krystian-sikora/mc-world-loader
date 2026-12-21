import { readFile, writeFile } from "node:fs/promises";
import { restartContainer } from "./docker";
import { containerName } from "./names";

function velocityTomlPath(): string {
  return process.env.VELOCITY_TOML ?? "/hub/velocity.toml";
}

function autostopperConfigPath(): string {
  return process.env.AUTOSTOPPER_CONFIG ?? "/hub/autostopper.yml";
}

function proxyContainerName(): string {
  return process.env.PROXY_CONTAINER ?? "mc-proxy";
}

function hasVelocityServer(toml: string, name: string): boolean {
  const pattern = new RegExp(`^${name}\\s*=`, "m");
  return pattern.test(toml);
}

function addVelocityServer(toml: string, name: string): string {
  if (hasVelocityServer(toml, name)) {
    return toml;
  }
  const line = `${name} = "${name}:25565"`;
  if (/^try\s*=/m.test(toml)) {
    return toml.replace(/^try\s*=/m, `${line}\ntry =`);
  }
  if (/^\[servers\]\s*$/m.test(toml)) {
    return toml.replace(/^\[servers\]\s*$/m, `[servers]\n${line}`);
  }
  throw new Error("velocity.toml is missing a [servers] section");
}

function hasAutostopperServer(yaml: string, name: string): boolean {
  const pattern = new RegExp(`server_name:\\s*${name}\\b`);
  return pattern.test(yaml);
}

function addAutostopperServer(yaml: string, name: string): string {
  if (hasAutostopperServer(yaml, name)) {
    return yaml;
  }
  const entry = `  - server_name: ${name}\n    container_name: ${containerName(name)}\n`;
  if (/^# Example:/m.test(yaml)) {
    return yaml.replace(/^# Example:/m, `${entry}# Example:`);
  }
  if (/^monitored_servers:\s*$/m.test(yaml)) {
    return `${yaml.trimEnd()}\n${entry}`;
  }
  throw new Error("autostopper config is missing monitored_servers");
}

export async function registerHubServer(name: string): Promise<boolean> {
  const tomlPath = velocityTomlPath();
  const yamlPath = autostopperConfigPath();
  const toml = await readFile(tomlPath, "utf8");
  const yaml = await readFile(yamlPath, "utf8");
  const nextToml = addVelocityServer(toml, name);
  const nextYaml = addAutostopperServer(yaml, name);
  const changed = nextToml !== toml || nextYaml !== yaml;

  if (nextToml !== toml) {
    await writeFile(tomlPath, nextToml);
  }
  if (nextYaml !== yaml) {
    await writeFile(yamlPath, nextYaml);
  }
  if (changed) {
    await restartContainer(proxyContainerName());
  }
  return changed;
}
