import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFRef,
  PDFString,
} from 'pdf-lib';
import { RC4, encodePasswordLegacy, md5 } from '@pdfsmaller/pdf-encrypt-lite';
import type * as PdfJsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

let pdfjsPromise: Promise<typeof PdfJsLib> | null = null;

/** Lazily load pdfjs-dist and bind its local bundled worker (0 bytes sent). */
export async function getPdfJs(): Promise<typeof PdfJsLib> {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist').then((mod) => {
      if (mod.GlobalWorkerOptions && !mod.GlobalWorkerOptions.workerSrc) {
        mod.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      }
      return mod;
    });
  }
  return pdfjsPromise;
}

export async function openPdfJsDoc(bytes: Uint8Array, password?: string): Promise<PdfJsLib.PDFDocumentProxy> {
  const pdfjs = await getPdfJs();
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    password: password ?? undefined,
  });
  return task.promise;
}

export async function renderPdfJsPage(
  pdfDoc: PdfJsLib.PDFDocumentProxy,
  pageNumber1Based: number,
  canvas: HTMLCanvasElement,
  scaleOrWidth: number,
  asMaxWidth = false,
): Promise<{ width: number; height: number; scale: number; rotation: number }> {
  const page = await pdfDoc.getPage(pageNumber1Based);
  const baseVp = page.getViewport({ scale: 1 });
  const scale = asMaxWidth ? scaleOrWidth / baseVp.width : scaleOrWidth;
  const vp = page.getViewport({ scale });
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return { width: canvas.width, height: canvas.height, scale, rotation: page.rotate };
}

export interface TextLineItem {
  text: string;
  /** Normalized 0..1 box relative to rendered viewport top-left */
  nx: number;
  ny: number;
  nw: number;
  nh: number;
}

export async function extractPageTextAndBoxes(
  pdfDoc: PdfJsLib.PDFDocumentProxy,
  pageNumber1Based: number,
): Promise<{ text: string; items: TextLineItem[] }> {
  const page = await pdfDoc.getPage(pageNumber1Based);
  const vp = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const chunks: string[] = [];
  const items: TextLineItem[] = [];
  let lastY: number | null = null;

  for (const raw of content.items) {
    if (!('str' in raw)) continue;
    const item = raw as { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean };
    const [tx, ty] = vp.convertToViewportPoint(item.transform[4], item.transform[5]);
    const h = Math.max(8, Math.abs(item.height || item.transform[3] || item.transform[0] || 12));
    const w = Math.max(4, item.width || item.str.length * (h * 0.45));

    if (lastY !== null && Math.abs(ty - lastY) > h * 0.6) {
      chunks.push('\n');
    } else if (chunks.length > 0 && !chunks[chunks.length - 1].endsWith('\n') && !chunks[chunks.length - 1].endsWith(' ') && item.str && !item.str.startsWith(' ')) {
      chunks.push(' ');
    }
    chunks.push(item.str);
    if (item.hasEOL) chunks.push('\n');
    lastY = ty;

    if (item.str.trim()) {
      items.push({
        text: item.str,
        nx: Math.max(0, tx / vp.width),
        ny: Math.max(0, (ty - h * 0.85) / vp.height),
        nw: Math.min(1, w / vp.width),
        nh: Math.min(1, (h * 1.15) / vp.height),
      });
    }
  }
  return {
    text: chunks.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(),
    items,
  };
}

const PDF_PADDING = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41,
  0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80,
  0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

function padPwd(pwd: string): Uint8Array {
  const raw = encodePasswordLegacy(pwd);
  const out = new Uint8Array(32);
  const copyLen = Math.min(32, raw.length);
  out.set(raw.subarray(0, copyLen), 0);
  if (copyLen < 32) out.set(PDF_PADDING.subarray(0, 32 - copyLen), copyLen);
  return out;
}

function bytesEqual(a: Uint8Array, b: Uint8Array, len = a.length): boolean {
  if (a.length < len || b.length < len) return false;
  for (let i = 0; i < len; i++) if (a[i] !== b[i]) return false;
  return true;
}

function int32LE(n: number): Uint8Array {
  const b = new Uint8Array(4);
  b[0] = n & 0xff;
  b[1] = (n >>> 8) & 0xff;
  b[2] = (n >>> 16) & 0xff;
  b[3] = (n >>> 24) & 0xff;
  return b;
}

function computeFileKey(
  password: string | Uint8Array,
  oBytes: Uint8Array,
  pVal: number,
  id0: Uint8Array,
  r: number,
  keyLen: number,
  encryptMeta: boolean,
): Uint8Array {
  const padded = typeof password === 'string' ? padPwd(password) : password.subarray(0, 32);
  const buf: number[] = [...padded, ...oBytes.subarray(0, 32), ...int32LE(pVal), ...id0];
  if (r >= 4 && !encryptMeta) buf.push(0xff, 0xff, 0xff, 0xff);
  let digest = md5(new Uint8Array(buf));
  if (r >= 3) {
    for (let i = 0; i < 50; i++) digest = md5(digest.subarray(0, keyLen));
  }
  return digest.subarray(0, keyLen);
}

function verifyUserKey(fileKey: Uint8Array, uBytes: Uint8Array, id0: Uint8Array, r: number): boolean {
  if (r === 2) {
    return bytesEqual(new RC4(fileKey).process(PDF_PADDING), uBytes, 32);
  }
  const h = md5(new Uint8Array([...PDF_PADDING, ...id0]));
  let enc = new RC4(fileKey).process(h);
  for (let i = 1; i <= 19; i++) {
    const k = new Uint8Array(fileKey.length);
    for (let j = 0; j < k.length; j++) k[j] = fileKey[j] ^ i;
    enc = new RC4(k).process(enc);
  }
  return bytesEqual(enc, uBytes, 16);
}

function computeOwnerUserPassword(ownerPwd: string, oBytes: Uint8Array, r: number, keyLen: number): Uint8Array {
  let d = md5(padPwd(ownerPwd));
  if (r >= 3) {
    for (let i = 0; i < 50; i++) d = md5(d.subarray(0, keyLen));
  }
  const key = d.subarray(0, keyLen);
  let out = oBytes.subarray(0, 32);
  if (r === 2) {
    return new RC4(key).process(out);
  }
  for (let i = 19; i >= 0; i--) {
    const k = new Uint8Array(key.length);
    for (let j = 0; j < k.length; j++) k[j] = key[j] ^ i;
    out = new RC4(k).process(out);
  }
  return out;
}

function pdfObjKey(fileKey: Uint8Array, objNum: number, genNum: number): Uint8Array {
  const material = new Uint8Array(fileKey.length + 5);
  material.set(fileKey, 0);
  material[fileKey.length] = objNum & 0xff;
  material[fileKey.length + 1] = (objNum >>> 8) & 0xff;
  material[fileKey.length + 2] = (objNum >>> 16) & 0xff;
  material[fileKey.length + 3] = genNum & 0xff;
  material[fileKey.length + 4] = (genNum >>> 8) & 0xff;
  const len = Math.min(16, fileKey.length + 5);
  return md5(material).subarray(0, len);
}

function toBytesFromPdfStr(s: PDFString | PDFHexString): Uint8Array {
  if (s instanceof PDFHexString) {
    const hex = s.asString().replace(/[^0-9a-fA-F]/g, '');
    const padded = hex.length % 2 ? hex + '0' : hex;
    const out = new Uint8Array(padded.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(padded.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  const raw = s.asString();
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i) & 0xff;
  return out;
}

function bytesToHexUpper(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/**
 * Losslessly decrypt RC4-40 / RC4-128 PDFs (V=1 or V=2) using pdf-lib.
 * Returns null if the PDF uses AES (V>=4), letting caller fall back cleanly.
 */
export async function tryLosslessRc4Decrypt(bytes: Uint8Array, password: string): Promise<Uint8Array | null> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const encRef = doc.context.trailerInfo.Encrypt;
  if (!encRef) return bytes;

  const encObj = doc.context.lookup(encRef);
  if (!(encObj instanceof PDFDict)) return null;

  const v = (encObj.get(PDFName.of('V')) as { asNumber?: () => number } | undefined)?.asNumber?.() ?? 0;
  const r = (encObj.get(PDFName.of('R')) as { asNumber?: () => number } | undefined)?.asNumber?.() ?? 0;
  const lengthBits = (encObj.get(PDFName.of('Length')) as { asNumber?: () => number } | undefined)?.asNumber?.() ?? (v === 1 ? 40 : 128);
  if (v !== 1 && v !== 2) return null; // AES / R>=4 falls back to raster unlock

  const oObj = encObj.get(PDFName.of('O'));
  const uObj = encObj.get(PDFName.of('U'));
  const pObj = encObj.get(PDFName.of('P')) as { asNumber?: () => number } | undefined;
  const idArr = doc.context.lookup(doc.context.trailerInfo.ID);
  if (!(oObj instanceof PDFString || oObj instanceof PDFHexString) || !(uObj instanceof PDFString || uObj instanceof PDFHexString) || !pObj?.asNumber || !(idArr instanceof PDFArray)) {
    return null;
  }

  const oBytes = toBytesFromPdfStr(oObj);
  const uBytes = toBytesFromPdfStr(uObj);
  const pVal = pObj.asNumber();
  const idFirst = idArr.get(0);
  if (!(idFirst instanceof PDFString || idFirst instanceof PDFHexString)) return null;
  const id0 = toBytesFromPdfStr(idFirst);
  const keyLen = Math.max(5, Math.min(16, Math.floor(lengthBits / 8)));

  let fileKey = computeFileKey(password, oBytes, pVal, id0, r, keyLen, true);
  if (!verifyUserKey(fileKey, uBytes, id0, r)) {
    const recoveredUser = computeOwnerUserPassword(password, oBytes, r, keyLen);
    const fk2 = computeFileKey(recoveredUser, oBytes, pVal, id0, r, keyLen, true);
    if (!verifyUserKey(fk2, uBytes, id0, r)) return null;
    fileKey = fk2;
  }

  const encObjectNum = encRef instanceof PDFRef ? encRef.objectNumber : -1;

  function decryptStringsInContainer(val: unknown, objKey: Uint8Array): unknown {
    if (val instanceof PDFString || val instanceof PDFHexString) {
      const plain = new RC4(objKey).process(toBytesFromPdfStr(val));
      return PDFHexString.of(bytesToHexUpper(plain));
    }
    if (val instanceof PDFArray) {
      for (let i = 0; i < val.size(); i++) {
        const cur = val.get(i);
        const rep = decryptStringsInContainer(cur, objKey);
        if (rep !== cur) val.set(i, rep as PDFHexString);
      }
    } else if (val instanceof PDFDict) {
      for (const [k, vItem] of val.entries()) {
        const rep = decryptStringsInContainer(vItem, objKey);
        if (rep !== vItem) val.set(k, rep as PDFHexString);
      }
    }
    return val;
  }

  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (ref.objectNumber === encObjectNum) continue;
    const key = pdfObjKey(fileKey, ref.objectNumber, ref.generationNumber);
    if (obj instanceof PDFRawStream) {
      decryptStringsInContainer(obj.dict, key);
      const plainStream = new RC4(key).process(obj.contents);
      const replacement = PDFRawStream.of(obj.dict, plainStream);
      doc.context.assign(ref, replacement);
    } else {
      decryptStringsInContainer(obj, key);
    }
  }

  if (encRef instanceof PDFRef) doc.context.delete(encRef);
  delete doc.context.trailerInfo.Encrypt;

  // Rebuild cleanly in a fresh PDFDocument so xref & streams are normalized
  const decryptedBytes = await doc.save({ useObjectStreams: false });
  const clean = await PDFDocument.load(decryptedBytes, { updateMetadata: false });
  return clean.save();
}

/** Convert a normalized viewport rectangle (top-left 0..1) into unrotated PDF page points. */
export function normRectToPdfRect(
  box: { x: number; y: number; width: number; height: number },
  rotationDeg: number,
  nx: number,
  ny: number,
  nw: number,
  nh: number,
): { x: number; y: number; width: number; height: number } {
  const rot = ((rotationDeg % 360) + 360) % 360;
  const mapPt = (vx: number, vy: number): [number, number] => {
    if (rot === 90) return [box.x + vy * box.width, box.y + vx * box.height];
    if (rot === 180) return [box.x + (1 - vx) * box.width, box.y + vy * box.height];
    if (rot === 270) return [box.x + (1 - vy) * box.width, box.y + (1 - vx) * box.height];
    return [box.x + vx * box.width, box.y + (1 - vy) * box.height];
  };
  const [x1, y1] = mapPt(nx, ny);
  const [x2, y2] = mapPt(nx + nw, ny + nh);
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}
