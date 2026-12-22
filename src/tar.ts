export type TarEntry = {
  name: string;
  data?: Uint8Array;
};

const BLOCK = 512;

function writeString(target: Uint8Array, offset: number, value: string, length: number): void {
  const bytes = new TextEncoder().encode(value);
  target.set(bytes.subarray(0, length), offset);
}

function splitName(name: string): { prefix: string; name: string } {
  if (name.length <= 100) {
    return { prefix: "", name };
  }
  const slash = name.lastIndexOf("/", 155);
  if (slash <= 0 || name.length - slash - 1 > 100) {
    throw new Error(`Tar entry name is too long: ${name}`);
  }
  return { prefix: name.slice(0, slash), name: name.slice(slash + 1) };
}

function octal(value: number, length: number): string {
  return value.toString(8).padStart(length - 1, "0") + "\0";
}

function header(entry: TarEntry): Uint8Array {
  const block = new Uint8Array(BLOCK);
  const isDirectory = entry.data === undefined;
  const name = isDirectory ? `${entry.name.replace(/\/$/, "")}/` : entry.name;
  const split = splitName(name);
  writeString(block, 0, split.name, 100);
  writeString(block, 100, octal(isDirectory ? 0o755 : 0o644, 8), 8);
  writeString(block, 108, octal(0, 8), 8);
  writeString(block, 116, octal(0, 8), 8);
  writeString(block, 124, octal(entry.data?.byteLength ?? 0, 12), 12);
  writeString(block, 136, octal(0, 12), 12);
  block.fill(0x20, 148, 156);
  block[156] = isDirectory ? 0x35 : 0x30;
  writeString(block, 257, "ustar\0", 6);
  writeString(block, 263, "00", 2);
  writeString(block, 345, split.prefix, 155);

  let checksum = 0;
  for (const byte of block) {
    checksum += byte;
  }
  writeString(block, 148, `${checksum.toString(8).padStart(6, "0")}\0 `, 8);
  return block;
}

export function buildTar(files: TarEntry[]): Uint8Array {
  const entries: TarEntry[] = [];
  const seenDirectories = new Set<string>();

  for (const file of files) {
    const parts = file.name.split("/");
    for (let i = 1; i < parts.length; i += 1) {
      const directory = parts.slice(0, i).join("/");
      if (!seenDirectories.has(directory)) {
        seenDirectories.add(directory);
        entries.push({ name: directory });
      }
    }
    entries.push(file);
  }

  const chunks: Uint8Array[] = [];
  for (const entry of entries) {
    chunks.push(header(entry));
    if (entry.data !== undefined && entry.data.byteLength > 0) {
      chunks.push(entry.data);
      const remainder = entry.data.byteLength % BLOCK;
      if (remainder !== 0) {
        chunks.push(new Uint8Array(BLOCK - remainder));
      }
    }
  }
  chunks.push(new Uint8Array(BLOCK * 2));
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function readString(buffer: Uint8Array, offset: number, length: number): string {
  const slice = buffer.subarray(offset, offset + length);
  const end = slice.indexOf(0);
  return new TextDecoder().decode(end === -1 ? slice : slice.subarray(0, end));
}

function readOctal(buffer: Uint8Array, offset: number, length: number): number {
  const text = readString(buffer, offset, length).trim();
  return text === "" ? 0 : Number.parseInt(text, 8);
}

export function readTar(archive: Uint8Array): TarEntry[] {
  const entries: TarEntry[] = [];
  let offset = 0;

  while (offset + BLOCK <= archive.byteLength) {
    const block = archive.subarray(offset, offset + BLOCK);
    const name = readString(block, 0, 100);
    if (name === "") {
      break;
    }
    const prefix = readString(block, 345, 155);
    const fullName = prefix === "" ? name : `${prefix}/${name}`;
    const size = readOctal(block, 124, 12);
    const type = String.fromCharCode(block[156] ?? 0);
    offset += BLOCK;
    if (offset + size > archive.byteLength) {
      throw new Error("Truncated tar archive");
    }
    const data = archive.subarray(offset, offset + size);
    offset += Math.ceil(size / BLOCK) * BLOCK;
    if (type === "5" || type === "0" || type === "\0") {
      entries.push(type === "5" ? { name: fullName.replace(/\/$/, "") } : { name: fullName, data });
    }
  }
  return entries;
}
