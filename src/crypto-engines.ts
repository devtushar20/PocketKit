/** Pure TypeScript cryptography, security analysis, X.509 ASN.1 decoding, Base32/TOTP & text readability engines. */

// --- Pure TypeScript FIPS 202 SHA-3 (224/256/384/512) & Keccak-256 ---
const RC_LO = new Uint32Array([
  0x00000001, 0x00008082, 0x0000808a, 0x80008000, 0x0000808b, 0x80000001, 0x80008081, 0x00008009,
  0x0000008a, 0x00000088, 0x80008009, 0x8000000a, 0x8000808b, 0x0000008b, 0x00008089, 0x00008003,
  0x00008002, 0x00000080, 0x0000800a, 0x8000000a, 0x80008081, 0x00008080, 0x80000001, 0x80008008,
]);
const RC_HI = new Uint32Array([
  0x00000000, 0x00000000, 0x80000000, 0x80000000, 0x00000000, 0x00000000, 0x80000000, 0x80000000,
  0x00000000, 0x00000000, 0x00000000, 0x00000000, 0x00000000, 0x80000000, 0x80000000, 0x80000000,
  0x80000000, 0x80000000, 0x00000000, 0x80000000, 0x80000000, 0x80000000, 0x00000000, 0x80000000,
]);
const RHO_OFFSETS = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];


function keccakF1600(lo: Uint32Array, hi: Uint32Array): void {
  const cLo = new Uint32Array(5), cHi = new Uint32Array(5);
  const bLo = new Uint32Array(25), bHi = new Uint32Array(25);
  for (let round = 0; round < 24; round++) {
    // Theta
    for (let x = 0; x < 5; x++) {
      cLo[x] = lo[x] ^ lo[x + 5] ^ lo[x + 10] ^ lo[x + 15] ^ lo[x + 20];
      cHi[x] = hi[x] ^ hi[x + 5] ^ hi[x + 10] ^ hi[x + 15] ^ hi[x + 20];
    }
    for (let x = 0; x < 5; x++) {
      const xPrev = (x + 4) % 5, xNext = (x + 1) % 5;
      const rLo = (cLo[xNext] << 1) | (cHi[xNext] >>> 31);
      const rHi = (cHi[xNext] << 1) | (cLo[xNext] >>> 31);
      const dLo = cLo[xPrev] ^ rLo;
      const dHi = cHi[xPrev] ^ rHi;
      for (let y = 0; y < 25; y += 5) {
        lo[x + y] ^= dLo;
        hi[x + y] ^= dHi;
      }
    }
    // Rho + Pi
    for (let i = 0; i < 25; i++) {
      const s = RHO_OFFSETS[i];
      let rLo: number, rHi: number;
      if (s === 0) {
        rLo = lo[i]; rHi = hi[i];
      } else if (s < 32) {
        rLo = (lo[i] << s) | (hi[i] >>> (32 - s));
        rHi = (hi[i] << s) | (lo[i] >>> (32 - s));
      } else {
        const s2 = s - 32;
        rLo = s2 === 0 ? hi[i] : (hi[i] << s2) | (lo[i] >>> (32 - s2));
        rHi = s2 === 0 ? lo[i] : (lo[i] << s2) | (hi[i] >>> (32 - s2));
      }
      const x = i % 5, y = Math.floor(i / 5);
      const destX = y, destY = (2 * x + 3 * y) % 5;
      const dIdx = destY * 5 + destX;
      bLo[dIdx] = rLo;
      bHi[dIdx] = rHi;
    }
    // Chi
    for (let y = 0; y < 25; y += 5) {
      for (let x = 0; x < 5; x++) {
        const i = y + x, n1 = y + ((x + 1) % 5), n2 = y + ((x + 2) % 5);
        lo[i] = bLo[i] ^ (~bLo[n1] & bLo[n2]);
        hi[i] = bHi[i] ^ (~bHi[n1] & bHi[n2]);
      }
    }
    // Iota
    lo[0] ^= RC_LO[round];
    hi[0] ^= RC_HI[round];
  }
}

export type Sha3Variant = 'SHA3-224' | 'SHA3-256' | 'SHA3-384' | 'SHA3-512' | 'Keccak-256';

export function sha3Hex(data: Uint8Array, variant: Sha3Variant): string {
  const rates: Record<Sha3Variant, number> = {
    'SHA3-224': 144,
    'SHA3-256': 136,
    'SHA3-384': 104,
    'SHA3-512': 72,
    'Keccak-256': 136,
  };
  const outBytes: Record<Sha3Variant, number> = {
    'SHA3-224': 28,
    'SHA3-256': 32,
    'SHA3-384': 48,
    'SHA3-512': 64,
    'Keccak-256': 32,
  };
  const suffix = variant === 'Keccak-256' ? 0x01 : 0x06;
  const rate = rates[variant];
  const outLen = outBytes[variant];

  const lo = new Uint32Array(25);
  const hi = new Uint32Array(25);
  const block = new Uint8Array(rate);

  let pos = 0;
  while (pos + rate <= data.length) {
    for (let i = 0; i < rate; i += 8) {
      const lane = i >>> 3;
      const wLo = data[pos + i] | (data[pos + i + 1] << 8) | (data[pos + i + 2] << 16) | (data[pos + i + 3] << 24);
      const wHi = data[pos + i + 4] | (data[pos + i + 5] << 8) | (data[pos + i + 6] << 16) | (data[pos + i + 7] << 24);
      lo[lane] ^= wLo;
      hi[lane] ^= wHi;
    }
    keccakF1600(lo, hi);
    pos += rate;
  }

  const rem = data.length - pos;
  block.set(data.subarray(pos));
  block[rem] ^= suffix;
  block[rate - 1] ^= 0x80;
  for (let i = 0; i < rate; i += 8) {
    const lane = i >>> 3;
    const wLo = block[i] | (block[i + 1] << 8) | (block[i + 2] << 16) | (block[i + 3] << 24);
    const wHi = block[i + 4] | (block[i + 5] << 8) | (block[i + 6] << 16) | (block[i + 7] << 24);
    lo[lane] ^= wLo;
    hi[lane] ^= wHi;
  }
  keccakF1600(lo, hi);

  const hexBytes: string[] = [];
  let emitted = 0;
  while (emitted < outLen) {
    const maxBytes = Math.min(rate, outLen - emitted);
    for (let i = 0; i < maxBytes; i++) {
      const lane = i >>> 3;
      const shift = (i & 3) * 8;
      const word = (i & 4) === 0 ? lo[lane] : hi[lane];
      hexBytes.push(((word >>> shift) & 0xff).toString(16).padStart(2, '0'));
    }
    emitted += maxBytes;
    if (emitted < outLen) keccakF1600(lo, hi);
  }
  return hexBytes.join('');
}

// --- Password Strength & Entropy Analysis ---
export interface PasswordAnalysis {
  length: number;
  poolSize: number;
  combinatorialBits: number;
  shannonBits: number;
  effectiveBits: number;
  score: 0 | 1 | 2 | 3 | 4;
  rating: 'veryWeak' | 'weak' | 'fair' | 'strong' | 'veryStrong';
  hasLower: boolean;
  hasUpper: boolean;
  hasDigit: boolean;
  hasSymbol: boolean;
  uniqueChars: number;
  warnings: string[];
  crackOnlineSeconds: number;
  crackOfflineSlowSeconds: number;
  crackOfflineFastSeconds: number;
}

export function analyzePassword(pw: string): PasswordAnalysis {
  const len = pw.length;
  const hasLower = /[a-z]/.test(pw);
  const hasUpper = /[A-Z]/.test(pw);
  const hasDigit = /\d/.test(pw);
  const hasSymbol = /[^a-zA-Z0-9]/.test(pw);

  let poolSize = 0;
  if (hasLower) poolSize += 26;
  if (hasUpper) poolSize += 26;
  if (hasDigit) poolSize += 10;
  if (hasSymbol) poolSize += 33;
  if (len > 0 && poolSize === 0) poolSize = 1;

  const combinatorialBits = len > 0 ? len * Math.log2(poolSize) : 0;

  // Per-character Shannon entropy * length
  let shannonBits = 0;
  const freq = new Map<string, number>();
  for (const ch of pw) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  if (len > 0) {
    let h = 0;
    for (const c of freq.values()) {
      const p = c / len;
      h -= p * Math.log2(p);
    }
    shannonBits = h * len;
  }

  const warnings: string[] = [];
  let penalty = 0;
  if (len > 0 && len < 8) { warnings.push('Shorter than 8 characters'); penalty += 20; }
  else if (len >= 8 && len < 12) { warnings.push('Consider using at least 12–16 characters'); }
  if (/(.)\1{2,}/.test(pw)) { warnings.push('Contains repeated characters (e.g. aaa, 111)'); penalty += 14; }
  if (/(012|123|234|345|456|567|678|789|abc|bcd|cde|qwerty|asdf|password|admin|welcome|letmein)/i.test(pw)) {
    warnings.push('Contains a predictable sequence or common word');
    penalty += 22;
  }
  if (/^(19|20)\d{2}$/.test(pw) || /\b(19|20)\d{2}\b/.test(pw)) {
    warnings.push('Contains a year pattern');
    penalty += 8;
  }

  const effectiveBits = Math.max(0, Math.min(combinatorialBits, shannonBits * 1.35 + combinatorialBits * 0.4) - penalty);
  const guesses = Math.pow(2, Math.min(128, Math.max(0, effectiveBits)));
  const score: 0 | 1 | 2 | 3 | 4 =
    len === 0 || effectiveBits < 28 ? 0
    : effectiveBits < 45 ? 1
    : effectiveBits < 65 ? 2
    : effectiveBits < 85 ? 3
    : 4;
  const ratingMap = ['veryWeak', 'weak', 'fair', 'strong', 'veryStrong'] as const;

  return {
    length: len,
    poolSize,
    combinatorialBits,
    shannonBits,
    effectiveBits,
    score,
    rating: ratingMap[score],
    hasLower,
    hasUpper,
    hasDigit,
    hasSymbol,
    uniqueChars: freq.size,
    warnings,
    crackOnlineSeconds: guesses / 10, // throttled ~10 guesses/sec
    crackOfflineSlowSeconds: guesses / 1e4, // bcrypt/argon2
    crackOfflineFastSeconds: guesses / 1e10, // fast GPU SHA-256 rig
  };
}

// --- Base32 & TOTP (RFC 4648 / RFC 6238) ---
const B32_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Decode(input: string): Uint8Array {
  const clean = input.toUpperCase().replace(/[\s=-]/g, '');
  if (!clean) throw new Error('Enter a Base32 secret');
  const out: number[] = [];
  let buffer = 0;
  let bitsLeft = 0;
  for (const ch of clean) {
    const val = B32_ALPHA.indexOf(ch);
    if (val < 0) throw new Error(`Invalid Base32 character: "${ch}"`);
    buffer = (buffer << 5) | val;
    bitsLeft += 5;
    if (bitsLeft >= 8) {
      bitsLeft -= 8;
      out.push((buffer >>> bitsLeft) & 0xff);
    }
  }
  return new Uint8Array(out);
}

export function base32Encode(bytes: Uint8Array): string {
  let out = '';
  let buffer = 0;
  let bitsLeft = 0;
  for (const b of bytes) {
    buffer = (buffer << 8) | b;
    bitsLeft += 8;
    while (bitsLeft >= 5) {
      bitsLeft -= 5;
      out += B32_ALPHA[(buffer >>> bitsLeft) & 31];
    }
  }
  if (bitsLeft > 0) out += B32_ALPHA[(buffer << (5 - bitsLeft)) & 31];
  return out;
}

export async function generateTotpCode(
  secretBytes: Uint8Array,
  epochMs: number,
  period = 30,
  digits = 6,
  algo: 'SHA-1' | 'SHA-256' | 'SHA-512' = 'SHA-1',
): Promise<string> {
  const counter = Math.floor(epochMs / 1000 / period);
  const msg = new Uint8Array(8);
  let c = BigInt(counter);
  for (let i = 7; i >= 0; i--) {
    msg[i] = Number(c & 0xffn);
    c >>= 8n;
  }
  const key = await crypto.subtle.importKey(
    'raw',
    secretBytes as unknown as BufferSource,
    { name: 'HMAC', hash: algo },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const offset = sig[sig.length - 1] & 0x0f;
  const bin =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);
  const mod = 10 ** digits;
  return String(bin % mod).padStart(digits, '0');
}

// --- Pure TS ASN.1 DER X.509 Certificate Decoder ---
interface AsnNode {
  tag: number;
  tagClass: number;
  constructed: boolean;
  headerLen: number;
  length: number;
  raw: Uint8Array;
  value: Uint8Array;
  children: AsnNode[];
}

function parseAsn1(buf: Uint8Array, start = 0): { node: AsnNode; next: number } {
  if (start >= buf.length) throw new Error('Unexpected end of DER data');
  const tagByte = buf[start];
  const tagClass = (tagByte >>> 6) & 3;
  const constructed = (tagByte & 0x20) !== 0;
  let tag = tagByte & 0x1f;
  let pos = start + 1;
  if (tag === 0x1f) {
    tag = 0;
    while (pos < buf.length) {
      const b = buf[pos++];
      tag = (tag << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) break;
    }
  }
  if (pos >= buf.length) throw new Error('Truncated DER length');
  let length = buf[pos++];
  if (length & 0x80) {
    const numBytes = length & 0x7f;
    if (numBytes === 0 || numBytes > 4 || pos + numBytes > buf.length) throw new Error('Unsupported DER length');
    length = 0;
    for (let i = 0; i < numBytes; i++) length = (length << 8) | buf[pos++];
  }
  const end = pos + length;
  if (end > buf.length) throw new Error('DER length exceeds input');
  const value = buf.subarray(pos, end);
  const raw = buf.subarray(start, end);
  const children: AsnNode[] = [];
  if (constructed) {
    let cp = pos;
    while (cp < end) {
      const child = parseAsn1(buf, cp);
      children.push(child.node);
      cp = child.next;
    }
  }
  return {
    node: { tag, tagClass, constructed, headerLen: pos - start, length, raw, value, children },
    next: end,
  };
}

const OID_NAMES: Record<string, string> = {
  '2.5.4.3': 'CN',
  '2.5.4.6': 'C',
  '2.5.4.7': 'L',
  '2.5.4.8': 'ST',
  '2.5.4.10': 'O',
  '2.5.4.11': 'OU',
  '1.2.840.113549.1.9.1': 'Email',
  '1.2.840.113549.1.1.1': 'RSA Encryption',
  '1.2.840.113549.1.1.5': 'SHA1withRSA',
  '1.2.840.113549.1.1.11': 'SHA256withRSA',
  '1.2.840.113549.1.1.12': 'SHA384withRSA',
  '1.2.840.113549.1.1.13': 'SHA512withRSA',
  '1.2.840.10045.2.1': 'EC Public Key',
  '1.2.840.10045.4.3.2': 'ECDSAwithSHA256',
  '1.2.840.10045.4.3.3': 'ECDSAwithSHA384',
  '1.3.101.112': 'Ed25519',
  '2.5.29.17': 'SubjectAltName',
  '2.5.29.19': 'BasicConstraints',
  '2.5.29.15': 'KeyUsage',
};

function decodeOid(bytes: Uint8Array): string {
  if (!bytes.length) return '';
  const first = bytes[0];
  const parts = [Math.floor(first / 40), first % 40];
  let val = 0;
  for (let i = 1; i < bytes.length; i++) {
    val = (val << 7) | (bytes[i] & 0x7f);
    if ((bytes[i] & 0x80) === 0) {
      parts.push(val);
      val = 0;
    }
  }
  return parts.join('.');
}

function decodeDerString(node: AsnNode): string {
  if (node.tag === 30) {
    // BMPString UTF-16BE
    let s = '';
    for (let i = 0; i + 1 < node.value.length; i += 2) {
      s += String.fromCharCode((node.value[i] << 8) | node.value[i + 1]);
    }
    return s;
  }
  return new TextDecoder().decode(node.value);
}

function decodeAsnTime(node: AsnNode): string {
  const s = new TextDecoder().decode(node.value);
  if (node.tag === 23) {
    // UTCTime YYMMDDHHMMSSZ
    const yy = Number(s.slice(0, 2));
    const year = yy >= 50 ? 1900 + yy : 2000 + yy;
    return `${year}-${s.slice(2, 4)}-${s.slice(4, 6)} ${s.slice(6, 8)}:${s.slice(8, 10)}:${s.slice(10, 12)} UTC`;
  }
  // GeneralizedTime YYYYMMDDHHMMSSZ
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)} ${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)} UTC`;
}

function decodeName(seq: AsnNode): string {
  const parts: string[] = [];
  for (const rdn of seq.children) {
    for (const atv of rdn.children) {
      if (atv.children.length >= 2) {
        const oid = decodeOid(atv.children[0].value);
        const label = OID_NAMES[oid] ?? oid;
        const val = decodeDerString(atv.children[1]);
        parts.push(`${label}=${val}`);
      }
    }
  }
  return parts.join(', ');
}

export interface DecodedCertificate {
  version: number;
  serialHex: string;
  signatureAlgorithm: string;
  issuer: string;
  subject: string;
  notBefore: string;
  notAfter: string;
  isExpired: boolean;
  publicKeyAlgorithm: string;
  publicKeyBits: number;
  sans: string[];
  derBytes: Uint8Array;
}

export function decodePemCertificate(pem: string): DecodedCertificate {
  const match = pem.match(/-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/);
  const b64 = (match ? match[1] : pem).replace(/\s+/g, '');
  if (!b64) throw new Error('Paste a PEM certificate starting with -----BEGIN CERTIFICATE-----');
  let rawBin: string;
  try { rawBin = atob(b64); } catch { throw new Error('Invalid Base64 in certificate'); }
  const der = new Uint8Array(rawBin.length);
  for (let i = 0; i < rawBin.length; i++) der[i] = rawBin.charCodeAt(i);

  const root = parseAsn1(der).node;
  if (root.children.length < 3) throw new Error('Not a valid X.509 certificate structure');
  const tbs = root.children[0];
  const sigAlgNode = root.children[1];

  let idx = 0;
  let version = 1;
  if (tbs.children[0]?.tagClass === 2 && tbs.children[0]?.tag === 0) {
    const vNode = tbs.children[0].children[0];
    version = (vNode?.value[0] ?? 0) + 1;
    idx = 1;
  }
  const serialNode = tbs.children[idx++];
  idx++; // signature alg inside tbs
  const issuerNode = tbs.children[idx++];
  const validityNode = tbs.children[idx++];
  const subjectNode = tbs.children[idx++];
  const spkiNode = tbs.children[idx++];

  const serialHex = Array.from(serialNode?.value ?? []).map((b) => b.toString(16).padStart(2, '0')).join(':');
  const sigOid = decodeOid(sigAlgNode.children[0]?.value ?? new Uint8Array());
  const signatureAlgorithm = OID_NAMES[sigOid] ?? sigOid;
  const issuer = decodeName(issuerNode);
  const subject = decodeName(subjectNode);
  const notBefore = validityNode?.children[0] ? decodeAsnTime(validityNode.children[0]) : '';
  const notAfter = validityNode?.children[1] ? decodeAsnTime(validityNode.children[1]) : '';
  const afterMs = Date.parse(notAfter.replace(' ', 'T').replace(' UTC', 'Z'));
  const isExpired = Number.isFinite(afterMs) ? afterMs < Date.now() : false;

  const pkOid = decodeOid(spkiNode?.children[0]?.children[0]?.value ?? new Uint8Array());
  const publicKeyAlgorithm = OID_NAMES[pkOid] ?? pkOid;
  const pkBitLen = spkiNode?.children[1]?.value ? Math.max(0, (spkiNode.children[1].value.length - 1) * 8) : 0;
  // Approximate RSA modulus bits cleanly (BIT STRING wraps SPKI sequence)
  let publicKeyBits = pkBitLen;
  if (pkOid === '1.2.840.113549.1.1.1' && spkiNode?.children[1]?.value.length > 5) {
    try {
      const innerRsa = parseAsn1(spkiNode.children[1].value.subarray(1)).node;
      const mod = innerRsa.children[0]?.value;
      if (mod) {
        const cleanBytes = mod[0] === 0 ? mod.length - 1 : mod.length;
        publicKeyBits = cleanBytes * 8;
      }
    } catch { /* fallback to bitLen */ }
  }

  const sans: string[] = [];
  for (let i = idx; i < tbs.children.length; i++) {
    const extWrap = tbs.children[i];
    if (extWrap.tagClass === 2 && extWrap.tag === 3 && extWrap.children[0]) {
      for (const extSeq of extWrap.children[0].children) {
        const oid = decodeOid(extSeq.children[0]?.value ?? new Uint8Array());
        if (oid === '2.5.29.17') {
          const oct = extSeq.children[extSeq.children.length - 1];
          if (oct) {
            try {
              const sanSeq = parseAsn1(oct.value).node;
              for (const gn of sanSeq.children) {
                if (gn.tag === 2) sans.push(`DNS:${new TextDecoder().decode(gn.value)}`);
                else if (gn.tag === 7 && gn.value.length === 4) sans.push(`IP:${Array.from(gn.value).join('.')}`);
                else if (gn.tag === 1 || gn.tag === 6) sans.push(new TextDecoder().decode(gn.value));
              }
            } catch { /* ignore */ }
          }
        }
      }
    }
  }

  return {
    version,
    serialHex,
    signatureAlgorithm,
    issuer,
    subject,
    notBefore,
    notAfter,
    isExpired,
    publicKeyAlgorithm,
    publicKeyBits,
    sans,
    derBytes: der,
  };
}

// --- Secret & PII Scrubber ---
export interface ScanFinding {
  kind: string;
  preview: string;
  start: number;
  end: number;
}

const SECRET_PATTERNS: { kind: string; re: RegExp }[] = [
  { kind: 'Private Key Block', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g },
  { kind: 'JWT Token', re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { kind: 'AWS Access Key', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { kind: 'GitHub Token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { kind: 'API Secret / Bearer', re: /\b(?:sk-[A-Za-z0-9_-]{20,}|Bearer\s+[A-Za-z0-9._-]{16,})\b/g },
  { kind: 'Email Address', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { kind: 'IPv4 Address', re: /\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g },
  { kind: 'US SSN', re: /\b\d{3}-\d{2}-\d{4}\b/g },
];

export function scanAndRedactSecrets(text: string): { redacted: string; findings: ScanFinding[] } {
  const hits: ScanFinding[] = [];
  for (const pat of SECRET_PATTERNS) {
    pat.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pat.re.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (hits.some((h) => !(end <= h.start || start >= h.end))) continue;
      hits.push({
        kind: pat.kind,
        preview: m[0].length > 24 ? `${m[0].slice(0, 10)}…${m[0].slice(-6)}` : m[0],
        start,
        end,
      });
    }
  }
  hits.sort((a, b) => a.start - b.start);
  let out = '';
  let pos = 0;
  for (const hit of hits) {
    out += text.slice(pos, hit.start);
    out += `[REDACTED:${hit.kind.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}]`;
    pos = hit.end;
  }
  out += text.slice(pos);
  return { redacted: out, findings: hits };
}

// --- Readability Checker ---
export function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const trimmed = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const m = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}

export interface ReadabilityReport {
  words: number;
  sentences: number;
  syllables: number;
  chars: number;
  complexWords: number;
  fleschEase: number;
  fkGrade: number;
  gunningFog: number;
  smog: number;
  ari: number;
  colemanLiau: number;
}

export function analyzeReadability(text: string): ReadabilityReport {
  const wordMatches = text.match(/[A-Za-z0-9\u00C0-\u024F'-]+/g) ?? [];
  const words = wordMatches.length;
  const sentences = Math.max(1, text.split(/[.!?]+(?=\s|$)/).filter((s) => s.trim().length > 0).length);
  let syllables = 0;
  let complexWords = 0;
  let letters = 0;
  for (const w of wordMatches) {
    const sy = countSyllables(w);
    syllables += sy;
    if (sy >= 3) complexWords++;
    letters += w.replace(/[^A-Za-z0-9]/g, '').length;
  }
  if (words === 0) {
    return { words: 0, sentences: 0, syllables: 0, chars: 0, complexWords: 0, fleschEase: 0, fkGrade: 0, gunningFog: 0, smog: 0, ari: 0, colemanLiau: 0 };
  }
  const wps = words / sentences;
  const spw = syllables / words;
  const fleschEase = 206.835 - 1.015 * wps - 84.6 * spw;
  const fkGrade = 0.39 * wps + 11.8 * spw - 15.59;
  const gunningFog = 0.4 * (wps + 100 * (complexWords / words));
  const smog = 1.043 * Math.sqrt(complexWords * (30 / sentences)) + 3.1291;
  const ari = 4.71 * (letters / words) + 0.5 * wps - 21.43;
  const L = (letters / words) * 100;
  const S = (sentences / words) * 100;
  const colemanLiau = 0.0588 * L - 0.296 * S - 15.8;

  return {
    words,
    sentences,
    syllables,
    chars: letters,
    complexWords,
    fleschEase,
    fkGrade,
    gunningFog,
    smog,
    ari,
    colemanLiau,
  };
}
