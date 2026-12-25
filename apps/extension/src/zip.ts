// A zip file, made here: what an .xlsx is, and what the stores take (scripts/build.ts). Compressed by the browser's
// own CompressionStream, so no library is packed.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
async function deflated(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Dated 1 January 2026 throughout, so that the same files make the same zip.
const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

export async function zip(files: readonly (readonly [name: string, content: string | Uint8Array])[]): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const raw = typeof content === "string" ? new TextEncoder().encode(content) : content;
    const packed = await deflated(raw);
    const path = new TextEncoder().encode(name);
    // The fields both headers share: version, UTF-8 names, deflate, time, date, checksum, sizes, the name's length.
    const shared = new DataView(new ArrayBuffer(26));
    shared.setUint16(0, 20, true);
    shared.setUint16(2, 0x0800, true);
    shared.setUint16(4, 8, true);
    shared.setUint16(8, DATE, true);
    shared.setUint32(10, crc32(raw), true);
    shared.setUint32(14, packed.length, true);
    shared.setUint32(18, raw.length, true);
    shared.setUint16(22, path.length, true);
    const common = new Uint8Array(shared.buffer);
    const local = joined([Uint8Array.of(0x50, 0x4b, 3, 4), common, path, packed]);
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, offset, true);
    directory.push(joined([Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), common, new Uint8Array(tail.buffer), path]));
    parts.push(local);
    offset += local.length;
  }
  const size = directory.reduce((sum, each) => sum + each.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return joined([...parts, ...directory, new Uint8Array(end.buffer)]);
}

export function joined(parts: readonly Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((sum, each) => sum + each.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
