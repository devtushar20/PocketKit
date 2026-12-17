/** Pure TypeScript data transformation, serialization, statistics, deduplication & XLSX generation engines. */
import { makeZip } from './zip';
import { csvCell } from './tools/json-csv';

// --- JSON <-> XML ---
function escXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function sanitizeTag(name: string): string {
  let clean = name.replace(/[^A-Za-z0-9_.-]/g, '_');
  if (!/^[A-Za-z_]/.test(clean)) clean = `item_${clean}`;
  return clean || 'item';
}

export function jsonToXml(value: unknown, rootTag = 'root', itemTag = 'item', indent = '  '): string {
  const build = (v: unknown, tag: string, depth: number): string => {
    const pad = indent.repeat(depth);
    const t = sanitizeTag(tag);
    if (v === null || v === undefined) return `${pad}<${t} />`;
    if (Array.isArray(v)) {
      if (v.length === 0) return `${pad}<${t} />`;
      return v.map((child) => build(child, tag === rootTag ? itemTag : t, depth)).join('\n');
    }
    if (typeof v === 'object') {
      const obj = v as Record<string, unknown>;
      const attrs: string[] = [];
      const children: [string, unknown][] = [];
      let textContent: string | null = null;
      for (const [k, val] of Object.entries(obj)) {
        if (k.startsWith('@') && k.length > 1 && (typeof val !== 'object' || val === null)) {
          attrs.push(` ${sanitizeTag(k.slice(1))}="${escXml(String(val ?? ''))}"`);
        } else if (k === '#text' && (typeof val !== 'object' || val === null)) {
          textContent = String(val ?? '');
        } else {
          children.push([k, val]);
        }
      }
      const attrStr = attrs.join('');
      if (children.length === 0 && textContent === null) return `${pad}<${t}${attrStr} />`;
      if (children.length === 0 && textContent !== null) return `${pad}<${t}${attrStr}>${escXml(textContent)}</${t}>`;
      const body = children
        .map(([ck, cv]) =>
          Array.isArray(cv)
            ? cv.map((el) => build(el, ck, depth + 1)).join('\n')
            : build(cv, ck, depth + 1),
        )
        .filter(Boolean)
        .join('\n');
      return `${pad}<${t}${attrStr}>\n${body}\n${pad}</${t}>`;
    }
    return `${pad}<${t}>${escXml(String(v))}</${t}>`;
  };

  const inner = Array.isArray(value)
    ? `${' '.repeat(0)}<${sanitizeTag(rootTag)}>\n${value.map((el) => build(el, itemTag, 1)).join('\n')}\n</${sanitizeTag(rootTag)}>`
    : build(value, rootTag, 0);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${inner}`;
}

export function xmlToJson(xmlSrc: string): Record<string, unknown> {
  if (!xmlSrc.trim()) throw new Error('Empty XML input');
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(xmlSrc, 'application/xml');
    const err = doc.querySelector('parsererror');
    if (err) throw new Error((err.textContent || 'Invalid XML').replace(/\s+/g, ' ').trim());
    const parseVal = (txt: string): unknown => {
      if (txt === 'true') return true;
      if (txt === 'false') return false;
      if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(txt) && txt.length < 16) return Number(txt);
      return txt;
    };
    const walk = (el: Element): unknown => {
      const obj: Record<string, unknown> = {};
      for (const a of Array.from(el.attributes)) obj[`@${a.name}`] = a.value;
      const childEls = Array.from(el.children);
      if (childEls.length === 0) {
        const text = (el.textContent ?? '').trim();
        if (Object.keys(obj).length === 0) return text === '' ? null : parseVal(text);
        if (text !== '') obj['#text'] = parseVal(text);
        return obj;
      }
      for (const ch of childEls) {
        const v = walk(ch);
        if (ch.tagName in obj) {
          const prev = obj[ch.tagName];
          obj[ch.tagName] = Array.isArray(prev) ? [...prev, v] : [prev, v];
        } else {
          obj[ch.tagName] = v;
        }
      }
      return obj;
    };
    return { [doc.documentElement.tagName]: walk(doc.documentElement) };
  }
  throw new Error('DOMParser is unavailable in this environment');
}

// --- JSON <-> YAML ---
export function jsonToYaml(val: unknown, indentSize = 2): string {
  const padStr = ' '.repeat(indentSize);
  const formatScalar = (v: unknown): string => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean' || typeof v === 'number') return String(v);
    const s = String(v);
    if (s === '') return '""';
    if (s.includes('\n')) return ''; // handled as block scalar
    if (/^(true|false|null|yes|no|on|off|~|-?\d+(\.\d+)?)$/i.test(s) || /^[\s#&*!|>'"%@`]|[:{}\[\],?]|^\s|\s$/.test(s)) {
      return JSON.stringify(s);
    }
    return s;
  };

  const dump = (v: unknown, depth: number): string => {
    const pad = padStr.repeat(depth);
    if (Array.isArray(v)) {
      if (v.length === 0) return '[]';
      return v
        .map((item) => {
          if (item && typeof item === 'object') {
            if (Array.isArray(item)) {
              const sub = dump(item, depth + 1);
              return item.length === 0 ? `${pad}- []` : `${pad}-\n${sub}`;
            }
            const entries = Object.entries(item);
            if (entries.length === 0) return `${pad}- {}`;
            const rendered = dump(item, depth + 1).split('\n');
            const first = rendered[0].trimStart();
            return [`${pad}- ${first}`, ...rendered.slice(1)].join('\n');
          }
          if (typeof item === 'string' && item.includes('\n')) {
            const lines = item.split('\n').map((l) => `${pad}${padStr}${l}`).join('\n');
            return `${pad}- |\n${lines}`;
          }
          return `${pad}- ${formatScalar(item)}`;
        })
        .join('\n');
    }
    if (v && typeof v === 'object') {
      const entries = Object.entries(v as Record<string, unknown>);
      if (entries.length === 0) return '{}';
      return entries
        .map(([k, val]) => {
          const safeKey = /^[A-Za-z_][A-Za-z0-9_.-]*$/.test(k) ? k : JSON.stringify(k);
          if (typeof val === 'string' && val.includes('\n')) {
            const block = val.split('\n').map((l) => `${pad}${padStr}${l}`).join('\n');
            return `${pad}${safeKey}: |\n${block}`;
          }
          if (val && typeof val === 'object') {
            if ((Array.isArray(val) && val.length === 0) || (!Array.isArray(val) && Object.keys(val).length === 0)) {
              return `${pad}${safeKey}: ${Array.isArray(val) ? '[]' : '{}'}`;
            }
            return `${pad}${safeKey}:\n${dump(val, depth + 1)}`;
          }
          return `${pad}${safeKey}: ${formatScalar(val)}`;
        })
        .join('\n');
    }
    return formatScalar(v);
  };

  return dump(val, 0);
}

interface YamlLine { indent: number; text: string; num: number }

function parseYamlScalar(raw: string): unknown {
  const s = raw.trim();
  if (s === '' || s === 'null' || s === '~') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === '[]') return [];
  if (s === '{}') return {};
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    if (s.startsWith('"')) {
      try { return JSON.parse(s); } catch { return s.slice(1, -1); }
    }
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if ((s.startsWith('[') && s.endsWith(']')) || (s.startsWith('{') && s.endsWith('}'))) {
    // Flow array/object split carefully
    if (s.startsWith('[')) {
      const inner = s.slice(1, -1).trim();
      return inner ? splitFlow(inner).map(parseYamlScalar) : [];
    }
    const inner = s.slice(1, -1).trim();
    const out: Record<string, unknown> = {};
    if (inner) {
      for (const pair of splitFlow(inner)) {
        const ci = pair.indexOf(':');
        if (ci < 0) throw new Error(`Invalid inline mapping entry: ${pair}`);
        const k = String(parseYamlScalar(pair.slice(0, ci)));
        out[k] = parseYamlScalar(pair.slice(ci + 1));
      }
    }
    return out;
  }
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(s)) return Number(s);
  return s;
}

function splitFlow(s: string): string[] {
  const parts: string[] = [];
  let cur = '';
  let depth = 0;
  let q = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      cur += c;
      if (c === q && s[i - 1] !== '\\') q = '';
    } else {
      if (c === '"' || c === "'") { q = c; cur += c; }
      else if (c === '[' || c === '{') { depth++; cur += c; }
      else if (c === ']' || c === '}') { depth--; cur += c; }
      else if (c === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; }
      else cur += c;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function stripYamlComment(line: string): string {
  let q = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === q && line[i - 1] !== '\\') q = '';
    } else {
      if (c === '"' || c === "'") q = c;
      else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
    }
  }
  return line;
}

function findUnquotedColon(text: string): number {
  let q = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === q && text[i - 1] !== '\\') q = '';
    } else {
      if (c === '"' || c === "'") q = c;
      else if (c === ':' && (i === text.length - 1 || /\s/.test(text[i + 1]))) return i;
    }
  }
  return -1;
}

export function yamlToJson(yamlSrc: string): unknown {
  const rawLines = yamlSrc.replace(/\r\n/g, '\n').split('\n');
  const lines: YamlLine[] = [];
  rawLines.forEach((raw, idx) => {
    if (/^\s*(---|\.\.\.)\s*$/.test(raw)) return;
    if (/^\s*\t/.test(raw)) throw new Error(`Line ${idx + 1}: YAML indentation must use spaces, not tabs`);
    const cleaned = stripYamlComment(raw).trimEnd();
    if (!cleaned.trim()) return;
    const indent = cleaned.length - cleaned.trimStart().length;
    lines.push({ indent, text: cleaned.trimStart(), num: idx + 1 });
  });
  if (!lines.length) throw new Error('Empty YAML document');

  let pos = 0;

  const parseBlockScalar = (baseIndent: number, fold: boolean): string => {
    const chunk: string[] = [];
    let scalarIndent = -1;
    while (pos < lines.length) {
      const ln = lines[pos];
      if (scalarIndent < 0) {
        if (ln.indent <= baseIndent) break;
        scalarIndent = ln.indent;
      } else if (ln.indent < scalarIndent) {
        break;
      }
      chunk.push(ln.text);
      pos++;
    }
    return chunk.join(fold ? ' ' : '\n');
  };

  const parseNode = (expectedIndent: number): unknown => {
    if (pos >= lines.length) return null;
    const cur = lines[pos];
    if (cur.text === '-' || cur.text.startsWith('- ')) {
      const arr: unknown[] = [];
      const listIndent = cur.indent;
      while (pos < lines.length && lines[pos].indent === listIndent && (lines[pos].text === '-' || lines[pos].text.startsWith('- '))) {
        const afterDash = lines[pos].text.slice(1).trim();
        const itemNum = lines[pos].num;
        pos++;
        if (!afterDash) {
          if (pos < lines.length && lines[pos].indent > listIndent) arr.push(parseNode(lines[pos].indent));
          else arr.push(null);
        } else if (afterDash === '|' || afterDash === '>') {
          arr.push(parseBlockScalar(listIndent, afterDash === '>'));
        } else {
          const ci = findUnquotedColon(afterDash);
          if (ci >= 0) {
            // Inline `- key: val` starts a mapping inside array
            const key = String(parseYamlScalar(afterDash.slice(0, ci)));
            const rest = afterDash.slice(ci + 1).trim();
            const mapObj: Record<string, unknown> = {};
            if (rest === '|' || rest === '>') {
              mapObj[key] = parseBlockScalar(listIndent, rest === '>');
            } else if (rest) {
              mapObj[key] = parseYamlScalar(rest);
            } else if (pos < lines.length && lines[pos].indent > listIndent + 1) {
              mapObj[key] = parseNode(lines[pos].indent);
            } else {
              mapObj[key] = null;
            }
            const subIndent = listIndent + 2;
            while (pos < lines.length && lines[pos].indent >= subIndent && !lines[pos].text.startsWith('- ')) {
              const subCi = findUnquotedColon(lines[pos].text);
              if (subCi < 0) throw new Error(`Line ${lines[pos].num}: Expected "key: value"`);
              const sk = String(parseYamlScalar(lines[pos].text.slice(0, subCi)));
              const sv = lines[pos].text.slice(subCi + 1).trim();
              const myIndent = lines[pos].indent;
              pos++;
              if (sv === '|' || sv === '>') mapObj[sk] = parseBlockScalar(myIndent, sv === '>');
              else if (sv) mapObj[sk] = parseYamlScalar(sv);
              else if (pos < lines.length && lines[pos].indent > myIndent) mapObj[sk] = parseNode(lines[pos].indent);
              else mapObj[sk] = null;
            }
            arr.push(mapObj);
          } else {
            void itemNum;
            arr.push(parseYamlScalar(afterDash));
          }
        }
      }
      return arr;
    }

    const ci0 = findUnquotedColon(cur.text);
    if (ci0 >= 0) {
      const obj: Record<string, unknown> = {};
      const mapIndent = cur.indent;
      while (pos < lines.length && lines[pos].indent === mapIndent && !(lines[pos].text === '-' || lines[pos].text.startsWith('- '))) {
        const line = lines[pos];
        const ci = findUnquotedColon(line.text);
        if (ci < 0) throw new Error(`Line ${line.num}: Expected "key: value"`);
        const key = String(parseYamlScalar(line.text.slice(0, ci)));
        const valPart = line.text.slice(ci + 1).trim();
        pos++;
        if (valPart === '|' || valPart === '>') {
          obj[key] = parseBlockScalar(mapIndent, valPart === '>');
        } else if (valPart) {
          obj[key] = parseYamlScalar(valPart);
        } else if (pos < lines.length && (lines[pos].indent > mapIndent || (lines[pos].indent === mapIndent && lines[pos].text.startsWith('- ')))) {
          obj[key] = parseNode(lines[pos].indent);
        } else {
          obj[key] = null;
        }
      }
      return obj;
    }

    void expectedIndent;
    pos++;
    return parseYamlScalar(cur.text);
  };

  return parseNode(lines[0].indent);
}

// --- Pure TS OOXML XLSX Builder (via makeZip) ---
function colIdxToLetter(idx: number): string {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function buildXlsxBlob(rows: string[][], sheetName = 'Sheet1'): Blob {
  const enc = new TextEncoder();
  const safeSheet = escXml(sheetName.replace(/[:\\/?*\[\]]/g, '').slice(0, 31) || 'Sheet1');

  const sheetRowsXml = rows
    .map((row, rIdx) => {
      const rNum = rIdx + 1;
      const cells = row
        .map((val, cIdx) => {
          const ref = `${colIdxToLetter(cIdx)}${rNum}`;
          if (val !== '' && /^-?(0|[1-9]\d*)(\.\d+)?$/.test(val.trim()) && val.trim().length < 15) {
            return `<c r="${ref}"><v>${val.trim()}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escXml(val ?? '')}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cells}</row>`;
    })
    .join('');

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '</Types>';

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbook =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets><sheet name="${safeSheet}" sheetId="1" r:id="rId1"/></sheets>` +
    '</workbook>';

  const wbRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '</Relationships>';

  const worksheet =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${sheetRowsXml}</sheetData>` +
    '</worksheet>';

  return makeZip([
    { name: '[Content_Types].xml', data: enc.encode(contentTypes) },
    { name: '_rels/.rels', data: enc.encode(rootRels) },
    { name: 'xl/workbook.xml', data: enc.encode(workbook) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(wbRels) },
    { name: 'xl/worksheets/sheet1.xml', data: enc.encode(worksheet) },
  ]);
}

// --- SQL INSERT / Query Result Table to CSV ---
export function sqlToCsv(sql: string): { csv: string; rowCount: number; colCount: number } {
  const trimmed = sql.trim();
  if (!trimmed) throw new Error('Enter SQL INSERT statements or a SQL result table');

  // Support pipe-delimited ASCII / psql / mysql / Markdown query tables first
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 2 && lines.every((l) => l.includes('|'))) {
    const dataRows: string[][] = [];
    for (const l of lines) {
      if (/^[\s|+:-]+$/.test(l)) continue; // separator line
      const stripped = l.replace(/^\|/, '').replace(/\|$/, '');
      dataRows.push(stripped.split('|').map((c) => c.trim()));
    }
    if (dataRows.length) {
      const colCount = Math.max(...dataRows.map((r) => r.length));
      return {
        csv: dataRows.map((r) => r.map(csvCell).join(',')).join('\n'),
        rowCount: dataRows.length,
        colCount,
      };
    }
  }

  // Parse INSERT INTO table (col1, col2) VALUES (...), (...);
  const insertRe = /insert\s+(?:ignore\s+)?into\s+[`"[\]]?[\w.]+[`"\]]?\s*(?:\(([^)]*)\))?\s*values\s*([\s\S]+?)(?:;|$)/gi;
  let headers: string[] | null = null;
  const rows: string[][] = [];
  let match: RegExpExecArray | null;

  const parseTuple = (tupleStr: string): string[] => {
    const vals: string[] = [];
    let i = 0;
    const n = tupleStr.length;
    while (i < n) {
      while (i < n && /\s/.test(tupleStr[i])) i++;
      if (i >= n) break;
      const c = tupleStr[i];
      if (c === "'" || c === '"') {
        const q = c;
        i++;
        let s = '';
        while (i < n) {
          if (tupleStr[i] === '\\' && i + 1 < n) {
            const nxt = tupleStr[i + 1];
            s += nxt === 'n' ? '\n' : nxt === 't' ? '\t' : nxt === 'r' ? '\r' : nxt;
            i += 2;
          } else if (tupleStr[i] === q && tupleStr[i + 1] === q) {
            s += q;
            i += 2;
          } else if (tupleStr[i] === q) {
            i++;
            break;
          } else {
            s += tupleStr[i++];
          }
        }
        vals.push(s);
        while (i < n && tupleStr[i] !== ',') i++;
        if (tupleStr[i] === ',') i++;
      } else {
        let end = i;
        let depth = 0;
        while (end < n && (tupleStr[end] !== ',' || depth > 0)) {
          if (tupleStr[end] === '(') depth++;
          else if (tupleStr[end] === ')') depth = Math.max(0, depth - 1);
          end++;
        }
        const raw = tupleStr.slice(i, end).trim();
        vals.push(/^null$/i.test(raw) ? '' : raw);
        i = end + 1;
      }
    }
    return vals;
  };

  while ((match = insertRe.exec(trimmed)) !== null) {
    const colsRaw = match[1];
    const valuesBlock = match[2];
    if (colsRaw && !headers) {
      headers = colsRaw.split(',').map((c) => c.trim().replace(/^[`"[\]]|[`"\]]$/g, ''));
    }
    // Extract parenthesized tuples
    let idx = 0;
    while (idx < valuesBlock.length) {
      if (valuesBlock[idx] === '(') {
        let j = idx + 1;
        let q = '';
        let depth = 1;
        while (j < valuesBlock.length && depth > 0) {
          const ch = valuesBlock[j];
          if (q) {
            if (ch === '\\') j++;
            else if (ch === q && valuesBlock[j + 1] === q) j++;
            else if (ch === q) q = '';
          } else {
            if (ch === "'" || ch === '"') q = ch;
            else if (ch === '(') depth++;
            else if (ch === ')') depth--;
          }
          j++;
        }
        const inner = valuesBlock.slice(idx + 1, j - 1);
        rows.push(parseTuple(inner));
        idx = j;
      } else {
        idx++;
      }
    }
  }

  if (!rows.length) throw new Error('No valid SQL INSERT statements or pipe table rows found');
  const colCount = Math.max(headers?.length ?? 0, ...rows.map((r) => r.length));
  const outRows = headers ? [headers, ...rows] : [Array.from({ length: colCount }, (_, i) => `col_${i + 1}`), ...rows];
  return {
    csv: outRows.map((r) => r.map(csvCell).join(',')).join('\n'),
    rowCount: rows.length,
    colCount,
  };
}

// --- Data Deduplicator ---
export function deduplicateLines(lines: string[], caseSensitive: boolean, keepLast: boolean): { kept: string[]; removed: number } {
  const ordered = keepLast ? [...lines].reverse() : lines;
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const l of ordered) {
    const k = caseSensitive ? l : l.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      kept.push(l);
    }
  }
  if (keepLast) kept.reverse();
  return { kept, removed: lines.length - kept.length };
}

export function deduplicateRows(rows: string[][], keyColIdx: number | 'all', caseSensitive: boolean, keepLast: boolean): { kept: string[][]; removed: number } {
  if (rows.length <= 1) return { kept: rows, removed: 0 };
  const [header, ...body] = rows;
  const ordered = keepLast ? [...body].reverse() : body;
  const seen = new Set<string>();
  const keptBody: string[][] = [];
  for (const r of ordered) {
    const rawKey = keyColIdx === 'all' ? JSON.stringify(r) : (r[keyColIdx] ?? '');
    const k = caseSensitive ? rawKey : rawKey.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      keptBody.push(r);
    }
  }
  if (keepLast) keptBody.reverse();
  return { kept: [header, ...keptBody], removed: body.length - keptBody.length };
}

// --- Descriptive Statistics ---
export interface StatsSummary {
  count: number;
  sum: number;
  mean: number;
  median: number;
  modes: number[];
  min: number;
  max: number;
  range: number;
  popStdDev: number;
  sampleStdDev: number;
  popVariance: number;
  q1: number;
  q3: number;
  iqr: number;
}

export function computeStats(nums: number[]): StatsSummary {
  if (!nums.length) throw new Error('Enter at least one valid number');
  const sorted = [...nums].sort((a, b) => a - b);
  const n = sorted.length;
  const sum = sorted.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const medianOf = (arr: number[]) => {
    const m = Math.floor(arr.length / 2);
    return arr.length % 2 === 1 ? arr[m] : (arr[m - 1] + arr[m]) / 2;
  };
  const median = medianOf(sorted);
  const lowerHalf = sorted.slice(0, Math.floor(n / 2));
  const upperHalf = sorted.slice(Math.ceil(n / 2));
  const q1 = lowerHalf.length ? medianOf(lowerHalf) : sorted[0];
  const q3 = upperHalf.length ? medianOf(upperHalf) : sorted[n - 1];

  const freq = new Map<number, number>();
  let maxFreq = 0;
  for (const x of sorted) {
    const f = (freq.get(x) ?? 0) + 1;
    freq.set(x, f);
    if (f > maxFreq) maxFreq = f;
  }
  const modes = maxFreq > 1 ? Array.from(freq.entries()).filter(([, f]) => f === maxFreq).map(([x]) => x) : [];
  const sqDiff = sorted.reduce((acc, x) => acc + (x - mean) ** 2, 0);
  const popVariance = sqDiff / n;
  const popStdDev = Math.sqrt(popVariance);
  const sampleStdDev = n > 1 ? Math.sqrt(sqDiff / (n - 1)) : 0;

  return {
    count: n,
    sum,
    mean,
    median,
    modes,
    min: sorted[0],
    max: sorted[n - 1],
    range: sorted[n - 1] - sorted[0],
    popStdDev,
    sampleStdDev,
    popVariance,
    q1,
    q3,
    iqr: q3 - q1,
  };
}

// --- Synthetic Data Generator ---
export type GenFieldType = 'id' | 'uuid' | 'fullName' | 'email' | 'phone' | 'date' | 'country' | 'city' | 'boolean' | 'integer' | 'price' | 'status';

const FIRST_NAMES = ['Aarav', 'Maya', 'Liam', 'Sofia', 'Noah', 'Elena', 'Kenji', 'Zara', 'Lucas', 'Priya', 'Omar', 'Chloe', 'Mateo', 'Hana'];
const LAST_NAMES = ['Sharma', 'Patel', 'Garcia', 'Miller', 'Tanaka', 'Khan', 'Rossi', 'Nguyen', 'Silva', 'Martin', 'Kim', 'Brown', 'Ali', 'Weber'];
const COUNTRIES = ['India', 'United States', 'Germany', 'Japan', 'Brazil', 'United Kingdom', 'Canada', 'France', 'Australia', 'Singapore'];
const CITIES = ['Bengaluru', 'Austin', 'Berlin', 'Tokyo', 'Toronto', 'London', 'Paris', 'Sydney', 'Singapore', 'Madrid'];
const STATUSES = ['active', 'pending', 'completed', 'archived'];

export function generateDataset(
  fields: { name: string; type: GenFieldType }[],
  rowCount: number,
  seed = Date.now(),
): Record<string, unknown>[] {
  // Fast deterministic PRNG (Mulberry32)
  let s = seed >>> 0;
  const rnd = () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(rnd() * 16).toString(16)).join('');

  const rows: Record<string, unknown>[] = [];
  for (let i = 1; i <= rowCount; i++) {
    const first = pick(FIRST_NAMES);
    const last = pick(LAST_NAMES);
    const row: Record<string, unknown> = {};
    for (const f of fields) {
      const key = f.name.trim() || f.type;
      switch (f.type) {
        case 'id': row[key] = i; break;
        case 'uuid': row[key] = `${hex(8)}-${hex(4)}-4${hex(3)}-${['8', '9', 'a', 'b'][Math.floor(rnd() * 4)]}${hex(3)}-${hex(12)}`; break;
        case 'fullName': row[key] = `${first} ${last}`; break;
        case 'email': row[key] = `${first.toLowerCase()}.${last.toLowerCase()}${Math.floor(rnd() * 99) + 1}@example.com`; break;
        case 'phone': row[key] = `+1-${200 + Math.floor(rnd() * 799)}-${100 + Math.floor(rnd() * 899)}-${1000 + Math.floor(rnd() * 8999)}`; break;
        case 'date': {
          const d = new Date(Date.UTC(2023, 0, 1) + Math.floor(rnd() * 730) * 86400_000);
          row[key] = d.toISOString().slice(0, 10);
          break;
        }
        case 'country': row[key] = pick(COUNTRIES); break;
        case 'city': row[key] = pick(CITIES); break;
        case 'boolean': row[key] = rnd() >= 0.5; break;
        case 'integer': row[key] = Math.floor(rnd() * 1000) + 1; break;
        case 'price': row[key] = Number((5 + rnd() * 495).toFixed(2)); break;
        case 'status': row[key] = pick(STATUSES); break;
      }
    }
    rows.push(row);
  }
  return rows;
}
