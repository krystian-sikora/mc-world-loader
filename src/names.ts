const RESERVED = new Set(["hub", "parkour", "speed-builders", "bedwars", "mc", "proxy", "worlds"]);

export function zipStem(filename: string): string {
  return filename.replace(/\.zip$/i, "").replace(/^\d+-/, "");
}

export function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug === "" ? "world" : slug;
}

export function allocateServerName(original: string, used: Set<string>): string {
  const base = slugify(zipStem(original));
  let name = base;
  let n = 2;
  while (used.has(name)) {
    name = `${base}-${n}`;
    n += 1;
  }
  used.add(name);
  return name;
}

export function containerName(serverName: string): string {
  return `minecraft-${serverName}`;
}

export function volumeName(worldId: string): string {
  return `mc-world-loader-${worldId}`;
}

export function initialUsedNames(): Set<string> {
  return new Set(RESERVED);
}
