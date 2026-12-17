/** Minimal QR Code encoder (byte mode, versions 1-10, ECC L/M/Q/H). No dependencies. */
export type Ecl = 'L' | 'M' | 'Q' | 'H';
const IDX: Record<Ecl, number> = { L: 0, M: 1, Q: 2, H: 3 };
const FMT: Record<Ecl, number> = { L: 1, M: 0, Q: 3, H: 2 };
const ECC = [[0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18], [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24], [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28]];
const BLK = [[0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4], [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5], [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8], [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8]];
export const MAX_VERSION = 10;

const bit = (x: number, i: number) => ((x >>> i) & 1) !== 0;
const rawModules = (v: number) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const a = Math.floor(v / 7) + 2; r -= (25 * a - 10) * a - 55; if (v >= 7) r -= 36; } return r; };
const dataWords = (v: number, e: Ecl) => Math.floor(rawModules(v) / 8) - ECC[IDX[e]][v] * BLK[IDX[e]][v];
const mul = (x: number, y: number) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
const divisor = (d: number) => { const r = new Array<number>(d).fill(0); r[d - 1] = 1; let root = 1; for (let i = 0; i < d; i++) { for (let j = 0; j < d; j++) { r[j] = mul(r[j], root); if (j + 1 < d) r[j] ^= r[j + 1]; } root = mul(root, 2); } return r; };
const remainder = (data: number[], div: number[]) => { const r = new Array<number>(div.length).fill(0); for (const b of data) { const f = b ^ r.shift()!; r.push(0); div.forEach((c, i) => (r[i] ^= mul(c, f))); } return r; };

export function maxBytes(e: Ecl): number { const cap = dataWords(MAX_VERSION, e) * 8 - 4 - 16; return Math.floor(cap / 8); }

export function encodeQr(text: string, ecl: Ecl): { size: number; version: number; modules: boolean[][] } {
  const bytes = Array.from(new TextEncoder().encode(text));
  let ver = 1;
  for (; ; ver++) {
    if (ver > MAX_VERSION) throw new Error(`Too long: this tool fits up to ${maxBytes(ecl)} bytes at level ${ecl}. Shorten the text or lower the error correction.`);
    if (4 + (ver < 10 ? 8 : 16) + bytes.length * 8 <= dataWords(ver, ecl) * 8) break;
  }
  const bits: number[] = []; const put = (v: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach((b) => put(b, 8));
  const cap = dataWords(ver, ecl) * 8; put(0, Math.min(4, cap - bits.length)); while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data: number[] = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));

  // Reed-Solomon + interleave
  const nb = BLK[IDX[ecl]][ver], el = ECC[IDX[ecl]][ver], raw = Math.floor(rawModules(ver) / 8), shortN = nb - (raw % nb), shortLen = Math.floor(raw / nb), div = divisor(el);
  const blocks: number[][] = []; for (let i = 0, k = 0; i < nb; i++) { const d = data.slice(k, k + shortLen - el + (i < shortN ? 0 : 1)); k += d.length; const e = remainder(d, div); if (i < shortN) d.push(0); blocks.push(d.concat(e)); }
  const all: number[] = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - el || j >= shortN) all.push(b[i]); });

  const size = ver * 4 + 17, m: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false)), fn: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x: number, y: number, d: boolean) => { m[y][x] = d; fn[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (cx: number, cy: number) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy; if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4); } };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const na = ver === 1 ? 0 : Math.floor(ver / 7) + 2, step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2, pos = [6]; for (let p = size - 7; pos.length < na; p -= step) pos.splice(1, 0, p);
  pos.forEach((cx, i) => pos.forEach((cy, j) => { if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  const drawFormat = (mask: number) => {
    const d = (FMT[ecl] << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((d << 10) | r) ^ 0x5412;
    for (let i = 0; i <= 5; i++) set(8, i, bit(b, i)); set(8, 7, bit(b, 6)); set(8, 8, bit(b, 7)); set(7, 8, bit(b, 8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(b, i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(b, i)); for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(b, i)); set(8, size - 8, true);
  };
  drawFormat(0);
  if (ver >= 7) { let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (ver << 12) | r; for (let i = 0; i < 18; i++) { const a = size - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, bit(b, i)); set(c, a, bit(b, i)); } }
  let k = 0; for (let right = size - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) { const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - v : v; if (!fn[y][x] && k < all.length * 8) { m[y][x] = bit(all[k >>> 3], 7 - (k & 7)); k++; } } }

  const applyMask = (mask: number) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const inv = [(x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0, (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, ((x * y) % 2) + ((x * y) % 3) === 0, (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (((x + y) % 2) + ((x * y) % 3)) % 2 === 0][mask]; if (!fn[y][x] && inv) m[y][x] = !m[y][x]; } };
  const penalty = () => {
    let p = 0, dark = 0; const lines = [...m, ...m[0].map((_, x) => m.map((r) => r[x]))];
    for (const row of lines) { let run = 1; for (let i = 1; i <= size; i++) { if (i < size && row[i] === row[i - 1]) run++; else { if (run >= 5) p += run - 2; run = 1; } } p += 40 * (row.map((b) => (b ? '1' : '0')).join('').match(/(?<=0000)1011101|1011101(?=0000)/g)?.length ?? 0); }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { if (m[y][x]) dark++; if (x < size - 1 && y < size - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3; }
    return p + (Math.ceil(Math.abs(dark * 20 - size * size * 10) / (size * size)) - 1) * 10;
  };
  let best = 0, bestP = Infinity; for (let mask = 0; mask < 8; mask++) { applyMask(mask); drawFormat(mask); const p = penalty(); if (p < bestP) { bestP = p; best = mask; } applyMask(mask); }
  applyMask(best); drawFormat(best);
  return { size, version: ver, modules: m };
}
