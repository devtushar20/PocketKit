/** Pure TypeScript GIF89a animated encoder with 256-color quantization and LZW compression. No dependencies. */

export interface GifFrameInput {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  /** Frame delay in milliseconds (clamped >= 20ms). */
  delayMs: number;
}

/** Quantize each frame onto a fast perceptual 6x8x5 uniform RGB palette + gray ramp (<= 256 colors). */
function buildUniformPalette(): Uint8Array {
  const pal = new Uint8Array(256 * 3);
  let idx = 0;
  // 6 * 7 * 6 = 252 colors
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 7; g++) {
      for (let b = 0; b < 6; b++) {
        pal[idx++] = Math.round((r * 255) / 5);
        pal[idx++] = Math.round((g * 255) / 6);
        pal[idx++] = Math.round((b * 255) / 5);
      }
    }
  }
  // 4 extra grayscale stops (252..255) — reserve 255 as transparency key when needed
  const grays = [42, 128, 212, 255];
  for (let i = 0; i < 4; i++) {
    pal[idx++] = grays[i];
    pal[idx++] = grays[i];
    pal[idx++] = grays[i];
  }
  return pal;
}

const PALETTE = buildUniformPalette();

function mapFrameToIndices(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const n = width * height;
  const out = new Uint8Array(n);
  // Ordered Bayer 2x2 dithering for smoother gradients without noise speckles
  const bayer = [
    [-10, 6],
    [10, -6],
  ];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const a = rgba[p + 3];
      if (a < 128) {
        out[y * width + x] = 255;
        continue;
      }
      const d = bayer[y & 1][x & 1];
      const r = Math.max(0, Math.min(255, rgba[p] + d));
      const g = Math.max(0, Math.min(255, rgba[p + 1] + d));
      const b = Math.max(0, Math.min(255, rgba[p + 2] + d));
      const ri = Math.round((r * 5) / 255);
      const gi = Math.round((g * 6) / 255);
      const bi = Math.round((b * 5) / 255);
      out[y * width + x] = ri * 42 + gi * 6 + bi;
    }
  }
  return out;
}

function lzwEncode(indices: Uint8Array, minCodeSize = 8): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const bytes: number[] = [];

  let curByte = 0;
  let curBits = 0;
  const writeBits = (code: number, size: number) => {
    curByte |= code << curBits;
    curBits += size;
    while (curBits >= 8) {
      bytes.push(curByte & 0xff);
      curByte >>>= 8;
      curBits -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let dict = new Map<number, number>();
  const resetDict = () => {
    dict = new Map();
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  writeBits(clearCode, codeSize);
  let prefix = indices[0] ?? 0;

  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 12) | k;
    const hit = dict.get(key);
    if (hit !== undefined) {
      prefix = hit;
    } else {
      writeBits(prefix, codeSize);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        if (nextCode > 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
      } else {
        writeBits(clearCode, codeSize);
        resetDict();
      }
      prefix = k;
    }
  }

  writeBits(prefix, codeSize);
  writeBits(eoiCode, codeSize);
  if (curBits > 0) bytes.push(curByte & 0xff);

  // Split into GIF sub-blocks (max 255 bytes each)
  const blocked: number[] = [minCodeSize];
  for (let off = 0; off < bytes.length; off += 255) {
    const chunk = bytes.slice(off, off + 255);
    blocked.push(chunk.length, ...chunk);
  }
  blocked.push(0); // block terminator
  return new Uint8Array(blocked);
}

export function encodeGif(frames: GifFrameInput[], loopCount = 0): Uint8Array {
  if (!frames.length) throw new Error('No frames provided');
  const width = Math.max(1, Math.round(frames[0].width));
  const height = Math.max(1, Math.round(frames[0].height));

  const chunks: Uint8Array[] = [];
  const u16 = (v: number) => new Uint8Array([v & 0xff, (v >>> 8) & 0xff]);
  const enc = new TextEncoder();

  // Header + Logical Screen Descriptor (Global Color Table 256 colors)
  chunks.push(enc.encode('GIF89a'));
  chunks.push(u16(width), u16(height));
  chunks.push(new Uint8Array([0xf7, 0x00, 0x00])); // GCT flag=1, color res=7, sort=0, size=7 (256)
  chunks.push(PALETTE);

  // Netscape 2.0 looping application extension
  if (loopCount >= 0) {
    chunks.push(
      new Uint8Array([
        0x21, 0xff, 0x0b,
        ...enc.encode('NETSCAPE2.0'),
        0x03, 0x01,
        loopCount & 0xff, (loopCount >>> 8) & 0xff,
        0x00,
      ]),
    );
  }

  for (const frame of frames) {
    const delayCs = Math.max(2, Math.round(frame.delayMs / 10));
    const hasAlpha = (() => {
      for (let i = 3; i < frame.rgba.length; i += 4) {
        if (frame.rgba[i] < 128) return true;
      }
      return false;
    })();
    // Graphic Control Extension
    chunks.push(
      new Uint8Array([
        0x21, 0xf9, 0x04,
        hasAlpha ? 0x09 : 0x04, // dispose to background if transparent, else keep
        delayCs & 0xff, (delayCs >>> 8) & 0xff,
        hasAlpha ? 255 : 0x00,
        0x00,
      ]),
    );
    // Image Descriptor
    chunks.push(new Uint8Array([0x2c]), u16(0), u16(0), u16(width), u16(height), new Uint8Array([0x00]));
    const idx = mapFrameToIndices(frame.rgba, width, height);
    chunks.push(lzwEncode(idx, 8));
  }

  chunks.push(new Uint8Array([0x3b])); // Trailer
  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}
