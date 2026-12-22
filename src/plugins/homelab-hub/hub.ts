import { readFile, writeFile } from "node:fs/promises";
import { restartContainer } from "../../docker";
import { containerName } from "../../names";

function velocityTomlPath(): string {
  return process.env.HUB_VELOCITY_TOML ?? "/hub/velocity.toml";
}

function autostopperConfigPath(): string {
  return process.env.HUB_AUTOSTOPPER_CONFIG ?? "/hub/autostopper.yml";
}

function proxyContainerName(): string {
  return process.env.HUB_PROXY_CONTAINER ?? "mc-proxy";
}

let queue: Promise<unknown> = Promise.resolve();

function serialized<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function hasVelocityServer(toml: string, name: string): boolean {
  return new RegExp(`^${name}\\s*=`, "m").test(toml);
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
  return new RegExp(`server_name:\\s*${name}\\b`).test(yaml);
}

function addAutostopperServer(yaml: string, name: string, container: string): string {
  if (hasAutostopperServer(yaml, name)) {
    return yaml;
  }
  const entry = `  - server_name: ${name}\n    container_name: ${container}\n`;
  if (/^# Example:/m.test(yaml)) {
    return yaml.replace(/^# Example:/m, `${entry}# Example:`);
  }
  if (/^monitored_servers:\s*$/m.test(yaml)) {
    return `${yaml.trimEnd()}\n${entry}`;
  }
  throw new Error("autostopper config is missing monitored_servers");
}

export function registerHubServer(name: string): Promise<boolean> {
  return serialized(async () => {
    const tomlPath = velocityTomlPath();
    const yamlPath = autostopperConfigPath();
    const toml = await readFile(tomlPath, "utf8");
    const yaml = await readFile(yamlPath, "utf8");
    const nextToml = addVelocityServer(toml, name);
    const nextYaml = addAutostopperServer(yaml, name, containerName(name));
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
  });
}
