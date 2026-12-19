const RESERVED = new Set([
  "hub",
  "parkour",
  "speed-builders",
  "bedwars",
  "mc",
  "proxy",
  "worlds",
]);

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

export function serverNameForZip(filename: string, allZips: string[]): string {
  const assigned = assignServerNames(allZips);
  const name = assigned.get(filename);
  if (!name) {
    throw new Error(`Unknown zip: ${filename}`);
  }
  return name;
}

export function assignServerNames(allZips: string[]): Map<string, string> {
  const used = new Set(RESERVED);
  const names = new Map<string, string>();
  const sorted = [...allZips].sort();

  for (const filename of sorted) {
    const base = slugify(zipStem(filename));
    let name = base;
    let n = 2;
    while (used.has(name)) {
      name = `${base}-${n}`;
      n += 1;
    }
    used.add(name);
    names.set(filename, name);
  }

  return names;
}

export function containerName(serverName: string): string {
  return `minecraft-${serverName}`;
}
