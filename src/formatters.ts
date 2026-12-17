/** Pure TypeScript developer formatters, validators, JSONPath, cURL converter, HTML entities & Cron engine. */

// --- HTML & XML Formatter ---
const HTML_VOID = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link',
  'meta', 'param', 'source', 'track', 'wbr',
]);

export function formatHtmlOrXml(src: string, indentStr = '  ', isXml = false): string {
  const tokens: string[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    if (src[i] === '<') {
      // Comment
      if (src.startsWith('<!--', i)) {
        const end = src.indexOf('-->', i + 4);
        const to = end >= 0 ? end + 3 : n;
        tokens.push(src.slice(i, to));
        i = to;
      } else if (src.startsWith('<![CDATA[', i)) {
        const end = src.indexOf(']]>', i + 9);
        const to = end >= 0 ? end + 3 : n;
        tokens.push(src.slice(i, to));
        i = to;
      } else {
        let end = i + 1;
        let q = '';
        while (end < n) {
          const c = src[end];
          if (q) {
            if (c === q) q = '';
          } else {
            if (c === '"' || c === "'") q = c;
            else if (c === '>') {
              end++;
              break;
            }
          }
          end++;
        }
        const tag = src.slice(i, end);
        tokens.push(tag);
        i = end;
        // Raw HTML script/style inner block
        if (!isXml) {
          const rawM = tag.match(/^<(script|style)\b[^>]*>$/i);
          if (rawM) {
            const closeRe = new RegExp(`</${rawM[1]}\\s*>`, 'i');
            const m = closeRe.exec(src.slice(i));
            if (m) {
              const inner = src.slice(i, i + m.index);
              if (inner.trim()) tokens.push(inner.trim());
              tokens.push(m[0]);
              i += m.index + m[0].length;
            }
          }
        }
      }
    } else {
      const next = src.indexOf('<', i);
      const txt = next < 0 ? src.slice(i) : src.slice(i, next);
      const collapsed = txt.replace(/\s+/g, ' ').trim();
      if (collapsed) tokens.push(collapsed);
      i = next < 0 ? n : next;
    }
  }

  const out: string[] = [];
  let depth = 0;
  for (let idx = 0; idx < tokens.length; idx++) {
    const tok = tokens[idx];
    if (tok.startsWith('</')) {
      depth = Math.max(0, depth - 1);
      out.push(`${indentStr.repeat(depth)}${tok}`);
    } else if (
      tok.startsWith('<?') ||
      tok.startsWith('<!') ||
      tok.startsWith('<!--')
    ) {
      out.push(`${indentStr.repeat(depth)}${tok}`);
    } else if (tok.startsWith('<')) {
      const nameM = tok.match(/^<\s*([^\s/>]+)/);
      const tagName = nameM ? nameM[1].toLowerCase() : '';
      const selfClose = tok.endsWith('/>') || (!isXml && HTML_VOID.has(tagName));
      // Keep simple inline text inside leaf tag on one line: <tag>text</tag>
      const next = tokens[idx + 1];
      const after = tokens[idx + 2];
      if (!selfClose && next && !next.startsWith('<') && !next.includes('\n') && next.length <= 80 && after?.startsWith('</')) {
        out.push(`${indentStr.repeat(depth)}${tok}${next}${after}`);
        idx += 2;
        continue;
      }
      out.push(`${indentStr.repeat(depth)}${tok}`);
      if (!selfClose) depth++;
    } else {
      out.push(`${indentStr.repeat(depth)}${tok}`);
    }
  }
  return out.join('\n');
}

export function minifyMarkup(src: string): string {
  return src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s+</g, '><')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateXml(src: string): { ok: boolean; error?: string } {
  if (!src.trim()) return { ok: false, error: 'Empty input' };
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(src, 'application/xml');
    const err = doc.querySelector('parsererror');
    if (err) {
      return { ok: false, error: (err.textContent || 'Invalid XML').replace(/\s+/g, ' ').trim() };
    }
    return { ok: true };
  }
  // Fallback tag balance check in non-DOM environments
  const stack: string[] = [];
  const stripped = src.replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[^>]*>/gi, '');
  const tags = stripped.match(/<\/?[^\s>/]+(?:\s+[^>]*)?\/?>/g) ?? [];
  for (const tg of tags) {
    if (tg.endsWith('/>')) continue;
    const nm = tg.replace(/^<\/?\s*/, '').split(/[\s/>]/)[0];
    if (tg.startsWith('</')) {
      const top = stack.pop();
      if (top !== nm) return { ok: false, error: `Mismatched closing tag </${nm}>` };
    } else {
      stack.push(nm);
    }
  }
  if (stack.length) return { ok: false, error: `Unclosed tag <${stack[stack.length - 1]}>` };
  return { ok: true };
}

// --- CSS Formatter & Minifier ---
export function formatCss(src: string, indentStr = '  '): string {
  const out: string[] = [];
  let depth = 0;
  let line = '';
  let i = 0;
  const n = src.length;
  const pushLine = () => {
    const trimmed = line.replace(/\s+/g, ' ').trim();
    if (trimmed) out.push(`${indentStr.repeat(depth)}${trimmed}`);
    line = '';
  };
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '*') {
      pushLine();
      const end = src.indexOf('*/', i + 2);
      const comment = src.slice(i, end < 0 ? n : end + 2);
      out.push(`${indentStr.repeat(depth)}${comment}`);
      i = end < 0 ? n : end + 2;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && (src[j] !== c || src[j - 1] === '\\')) j++;
      line += src.slice(i, Math.min(n, j + 1));
      i = j + 1;
      continue;
    }
    if (c === '{') {
      const sel = line.replace(/\s+/g, ' ').trim();
      out.push(`${indentStr.repeat(depth)}${sel ? sel + ' ' : ''}{`);
      depth++;
      line = '';
      i++;
      continue;
    }
    if (c === '}') {
      pushLine();
      depth = Math.max(0, depth - 1);
      out.push(`${indentStr.repeat(depth)}}`);
      if (depth === 0) out.push('');
      i++;
      continue;
    }
    if (c === ';') {
      line += ';';
      pushLine();
      i++;
      continue;
    }
    line += c === '\n' || c === '\r' || c === '\t' ? ' ' : c;
    i++;
  }
  pushLine();
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function minifyCss(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

// --- JavaScript / TypeScript Formatter & Minifier ---
export function formatJs(src: string, indentStr = '  '): string {
  let out = '';
  let depth = 0;
  let i = 0;
  const n = src.length;
  let atLineStart = true;
  let prevNonWs = '';
  let parenDepth = 0;

  const emitIndent = () => {
    if (atLineStart) {
      out += indentStr.repeat(depth);
      atLineStart = false;
    }
  };
  const newline = () => {
    out = out.replace(/[ \t]+$/, '');
    out += '\n';
    atLineStart = true;
  };

  while (i < n) {
    const c = src[i];
    // Comments
    if (c === '/' && src[i + 1] === '/') {
      const end = src.indexOf('\n', i + 2);
      const cmt = src.slice(i, end < 0 ? n : end).trimEnd();
      emitIndent();
      if (!atLineStart && out.length && !out.endsWith(' ') && !out.endsWith('\n')) out += ' ';
      out += cmt;
      newline();
      i = end < 0 ? n : end + 1;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const cmt = src.slice(i, end < 0 ? n : end + 2);
      emitIndent();
      out += cmt;
      i = end < 0 ? n : end + 2;
      if (cmt.includes('\n')) newline();
      else out += ' ';
      continue;
    }
    // Strings & templates
    if (c === '"' || c === "'" || c === '`') {
      emitIndent();
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === c) { j++; break; }
        j++;
      }
      const lit = src.slice(i, j);
      out += lit;
      prevNonWs = c;
      i = j;
      continue;
    }
    // Whitespace
    if (/\s/.test(c)) {
      let hasNewline = c === '\n';
      let j = i + 1;
      while (j < n && /\s/.test(src[j])) {
        if (src[j] === '\n') hasNewline = true;
        j++;
      }
      if (!atLineStart) {
        if (hasNewline && /[;{}),\]\w"'`]/.test(prevNonWs) && !out.endsWith('\n')) {
          out += ' ';
        } else if (!out.endsWith(' ') && !out.endsWith('\n') && !'(.[!'.includes(prevNonWs)) {
          out += ' ';
        }
      }
      i = j;
      continue;
    }

    if (c === '(') parenDepth++;
    if (c === ')') parenDepth = Math.max(0, parenDepth - 1);

    if (c === '{') {
      if (!atLineStart && !out.endsWith(' ') && !out.endsWith('(') && !out.endsWith('[')) out += ' ';
      emitIndent();
      out += '{';
      depth++;
      newline();
      prevNonWs = '{';
      i++;
      continue;
    }
    if (c === '}') {
      if (!atLineStart) newline();
      depth = Math.max(0, depth - 1);
      emitIndent();
      out += '}';
      prevNonWs = '}';
      i++;
      // Keep `} else` or `});` / `},` compact
      const rest = src.slice(i).trimStart();
      if (!/^(else|catch|finally|while|[;,)\]])/.test(rest)) {
        newline();
      } else if (/^(else|catch|finally|while)\b/.test(rest)) {
        out += ' ';
      }
      continue;
    }
    if (c === ';' && parenDepth === 0) {
      emitIndent();
      out += ';';
      newline();
      prevNonWs = ';';
      i++;
      continue;
    }
    if (c === ',') {
      emitIndent();
      out += ', ';
      prevNonWs = ',';
      i++;
      continue;
    }

    emitIndent();
    out += c;
    prevNonWs = c;
    i++;
  }
  return out.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+$/gm, '').trim();
}

export function minifyJs(src: string): string {
  let out = '';
  let i = 0;
  const n = src.length;
  let lastWord = false;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') {
      const end = src.indexOf('\n', i + 2);
      i = end < 0 ? n : end + 1;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end < 0 ? n : end + 2;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === c) { j++; break; }
        j++;
      }
      out += src.slice(i, j);
      lastWord = false;
      i = j;
      continue;
    }
    if (/\s/.test(c)) {
      let j = i + 1;
      while (j < n && /\s/.test(src[j])) j++;
      const next = src[j] ?? '';
      if (lastWord && /[\w$]/.test(next)) out += ' ';
      i = j;
      continue;
    }
    out += c;
    lastWord = /[\w$]/.test(c);
    i++;
  }
  return out.trim();
}

// --- JSON Schema Validator & Inference ---
export interface SchemaValidationIssue {
  path: string;
  message: string;
}

export function validateJsonSchema(
  data: unknown,
  schema: Record<string, unknown>,
  rootSchema = schema,
  path = '$',
): SchemaValidationIssue[] {
  const issues: SchemaValidationIssue[] = [];

  if (typeof schema.$ref === 'string' && schema.$ref.startsWith('#/')) {
    const parts = schema.$ref.slice(2).split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
    let target: unknown = rootSchema;
    for (const p of parts) {
      if (target && typeof target === 'object') target = (target as Record<string, unknown>)[p];
      else { target = undefined; break; }
    }
    if (target && typeof target === 'object' && !Array.isArray(target)) {
      return validateJsonSchema(data, target as Record<string, unknown>, rootSchema, path);
    }
    issues.push({ path, message: `Unresolved $ref: ${schema.$ref}` });
    return issues;
  }

  if (Array.isArray(schema.enum)) {
    const ok = schema.enum.some((v) => JSON.stringify(v) === JSON.stringify(data));
    if (!ok) issues.push({ path, message: `Value must be one of ${JSON.stringify(schema.enum)}` });
  }
  if ('const' in schema && JSON.stringify(schema.const) !== JSON.stringify(data)) {
    issues.push({ path, message: `Value must equal ${JSON.stringify(schema.const)}` });
  }

  const actualType =
    data === null ? 'null'
    : Array.isArray(data) ? 'array'
    : typeof data === 'number' ? (Number.isInteger(data) ? 'integer' : 'number')
    : typeof data;

  if (schema.type !== undefined) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    const typeOk = allowed.some((t) => t === actualType || (t === 'number' && actualType === 'integer'));
    if (!typeOk) {
      issues.push({ path, message: `Expected ${allowed.join(' | ')}, got ${actualType}` });
      return issues;
    }
  }

  if (typeof data === 'string') {
    if (typeof schema.minLength === 'number' && data.length < schema.minLength) {
      issues.push({ path, message: `Length ${data.length} < minLength ${schema.minLength}` });
    }
    if (typeof schema.maxLength === 'number' && data.length > schema.maxLength) {
      issues.push({ path, message: `Length ${data.length} > maxLength ${schema.maxLength}` });
    }
    if (typeof schema.pattern === 'string') {
      try {
        if (!new RegExp(schema.pattern).test(data)) {
          issues.push({ path, message: `Does not match pattern /${schema.pattern}/` });
        }
      } catch {
        issues.push({ path, message: `Invalid schema regex pattern: ${schema.pattern}` });
      }
    }
    if (schema.format === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data)) {
      issues.push({ path, message: 'Invalid email format' });
    }
    if (schema.format === 'uri') {
      try { new URL(data); } catch { issues.push({ path, message: 'Invalid URI format' }); }
    }
    if (schema.format === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
      issues.push({ path, message: 'Invalid ISO date (YYYY-MM-DD)' });
    }
  }

  if (typeof data === 'number') {
    if (typeof schema.minimum === 'number' && data < schema.minimum) issues.push({ path, message: `Value ${data} < minimum ${schema.minimum}` });
    if (typeof schema.maximum === 'number' && data > schema.maximum) issues.push({ path, message: `Value ${data} > maximum ${schema.maximum}` });
    if (typeof schema.exclusiveMinimum === 'number' && data <= schema.exclusiveMinimum) issues.push({ path, message: `Value ${data} <= exclusiveMinimum ${schema.exclusiveMinimum}` });
    if (typeof schema.exclusiveMaximum === 'number' && data >= schema.exclusiveMaximum) issues.push({ path, message: `Value ${data} >= exclusiveMaximum ${schema.exclusiveMaximum}` });
    if (typeof schema.multipleOf === 'number' && schema.multipleOf > 0 && Math.abs(data % schema.multipleOf) > 1e-9) {
      issues.push({ path, message: `Value ${data} is not a multipleOf ${schema.multipleOf}` });
    }
  }

  if (Array.isArray(data)) {
    if (typeof schema.minItems === 'number' && data.length < schema.minItems) issues.push({ path, message: `Array has ${data.length} items < minItems ${schema.minItems}` });
    if (typeof schema.maxItems === 'number' && data.length > schema.maxItems) issues.push({ path, message: `Array has ${data.length} items > maxItems ${schema.maxItems}` });
    if (schema.uniqueItems === true) {
      const seen = new Set<string>();
      for (const el of data) {
        const key = JSON.stringify(el);
        if (seen.has(key)) { issues.push({ path, message: 'Array items must be unique' }); break; }
        seen.add(key);
      }
    }
    if (schema.items && typeof schema.items === 'object' && !Array.isArray(schema.items)) {
      data.forEach((item, idx) => {
        issues.push(...validateJsonSchema(item, schema.items as Record<string, unknown>, rootSchema, `${path}[${idx}]`));
      });
    }
  }

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(schema.required)) {
      for (const req of schema.required) {
        if (typeof req === 'string' && !(req in obj)) {
          issues.push({ path: `${path}.${req}`, message: `Missing required property "${req}"` });
        }
      }
    }
    const props = (schema.properties && typeof schema.properties === 'object' ? schema.properties : {}) as Record<string, Record<string, unknown>>;
    for (const [k, v] of Object.entries(obj)) {
      if (props[k]) {
        issues.push(...validateJsonSchema(v, props[k], rootSchema, `${path}.${k}`));
      } else if (schema.additionalProperties === false) {
        issues.push({ path: `${path}.${k}`, message: `Unexpected additional property "${k}"` });
      }
    }
  }

  return issues;
}

export function inferJsonSchema(sample: unknown): Record<string, unknown> {
  if (sample === null) return { type: 'null' };
  if (Array.isArray(sample)) {
    return {
      type: 'array',
      items: sample.length ? inferJsonSchema(sample[0]) : {},
    };
  }
  if (typeof sample === 'object') {
    const obj = sample as Record<string, unknown>;
    const keys = Object.keys(obj);
    const properties: Record<string, unknown> = {};
    for (const k of keys) properties[k] = inferJsonSchema(obj[k]);
    return { type: 'object', required: keys, properties };
  }
  if (typeof sample === 'number') return { type: Number.isInteger(sample) ? 'integer' : 'number' };
  return { type: typeof sample };
}

// --- JSONPath Query Engine ---
export function queryJsonPath(root: unknown, expr: string): unknown[] {
  const raw = expr.trim();
  if (!raw || !raw.startsWith('$')) throw new Error('JSONPath must start with $');
  let rest = raw.slice(1);
  let current: unknown[] = [root];

  const tokenize = (p: string): string[] => {
    const segs: string[] = [];
    let k = 0;
    while (k < p.length) {
      if (p.startsWith('..', k)) {
        segs.push('..');
        k += 2;
        if (p[k] === '[') continue;
        let end = k;
        while (end < p.length && p[end] !== '.' && p[end] !== '[') end++;
        if (end > k) { segs.push(p.slice(k, end)); k = end; }
        continue;
      }
      if (p[k] === '.') {
        k++;
        let end = k;
        while (end < p.length && p[end] !== '.' && p[end] !== '[') end++;
        if (end > k) segs.push(p.slice(k, end));
        k = end;
        continue;
      }
      if (p[k] === '[') {
        const end = p.indexOf(']', k + 1);
        if (end < 0) throw new Error('Unclosed bracket [');
        segs.push(p.slice(k, end + 1));
        k = end + 1;
        continue;
      }
      let end = k;
      while (end < p.length && p[end] !== '.' && p[end] !== '[') end++;
      segs.push(p.slice(k, end));
      k = end;
    }
    return segs;
  };

  const collectRecursive = (val: unknown, out: unknown[]) => {
    out.push(val);
    if (Array.isArray(val)) val.forEach((v) => collectRecursive(v, out));
    else if (val && typeof val === 'object') Object.values(val).forEach((v) => collectRecursive(v, out));
  };

  const segs = tokenize(rest);
  for (let sIdx = 0; sIdx < segs.length; sIdx++) {
    const seg = segs[sIdx];
    if (seg === '..') {
      const descendants: unknown[] = [];
      current.forEach((v) => collectRecursive(v, descendants));
      current = descendants;
      continue;
    }
    const next: unknown[] = [];
    if (seg === '*' || seg === '[*]') {
      for (const item of current) {
        if (Array.isArray(item)) next.push(...item);
        else if (item && typeof item === 'object') next.push(...Object.values(item));
      }
    } else if (seg.startsWith('[')) {
      const inner = seg.slice(1, -1).trim();
      if (inner.startsWith('?(') && inner.endsWith(')')) {
        // Simple filter: ?(@.field op value)
        const cond = inner.slice(2, -1).trim();
        const m = cond.match(/^@\.([A-Za-z0-9_$-]+)\s*(===|==|!==|!=|>=|<=|>|<)\s*(.+)$/);
        if (!m) throw new Error(`Unsupported filter expression: ${inner}`);
        const [, field, op, rawRhs] = m;
        let rhs: unknown = rawRhs.trim();
        if ((rhs as string).startsWith("'") && (rhs as string).endsWith("'")) rhs = (rhs as string).slice(1, -1);
        else if ((rhs as string).startsWith('"') && (rhs as string).endsWith('"')) rhs = (rhs as string).slice(1, -1);
        else if (rhs === 'true') rhs = true;
        else if (rhs === 'false') rhs = false;
        else if (rhs === 'null') rhs = null;
        else if (!Number.isNaN(Number(rhs))) rhs = Number(rhs);

        const matchItem = (obj: unknown) => {
          if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
          const lhs = (obj as Record<string, unknown>)[field];
          if (op === '==' || op === '===') return lhs === rhs;
          if (op === '!=' || op === '!==') return lhs !== rhs;
          if (typeof lhs === 'number' && typeof rhs === 'number') {
            if (op === '>') return lhs > rhs;
            if (op === '<') return lhs < rhs;
            if (op === '>=') return lhs >= rhs;
            if (op === '<=') return lhs <= rhs;
          }
          return false;
        };
        for (const item of current) {
          if (Array.isArray(item)) item.filter(matchItem).forEach((x) => next.push(x));
          else if (matchItem(item)) next.push(item);
        }
      } else if (inner.includes(':')) {
        const [a, b] = inner.split(':');
        for (const item of current) {
          if (Array.isArray(item)) {
            const start = a ? Number(a) : 0;
            const end = b ? Number(b) : item.length;
            next.push(...item.slice(start, end));
          }
        }
      } else {
        const key = inner.replace(/^['"]|['"]$/g, '');
        for (const item of current) {
          if (Array.isArray(item) && /^-?\d+$/.test(key)) {
            const i = Number(key) < 0 ? item.length + Number(key) : Number(key);
            if (i >= 0 && i < item.length) next.push(item[i]);
          } else if (item && typeof item === 'object' && key in (item as Record<string, unknown>)) {
            next.push((item as Record<string, unknown>)[key]);
          }
        }
      }
    } else {
      for (const item of current) {
        if (item && typeof item === 'object' && !Array.isArray(item) && seg in (item as Record<string, unknown>)) {
          next.push((item as Record<string, unknown>)[seg]);
        }
      }
    }
    current = next;
  }
  return current;
}

// --- cURL Converter ---
export interface ParsedCurl {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

export function parseCurlCommand(cmd: string): ParsedCurl {
  // Tokenize shell-quoted arguments
  const normalized = cmd.replace(/\\\r?\n/g, ' ').trim();
  if (!normalized) throw new Error('Enter a cURL command');
  const args: string[] = [];
  let cur = '';
  let q: '' | "'" | '"' = '';
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized[i];
    if (q) {
      if (c === '\\' && q === '"' && i + 1 < normalized.length) { cur += normalized[++i]; }
      else if (c === q) q = '';
      else cur += c;
    } else {
      if (c === "'" || c === '"') q = c;
      else if (/\s/.test(c)) { if (cur) { args.push(cur); cur = ''; } }
      else cur += c;
    }
  }
  if (cur) args.push(cur);

  let method = '';
  let url = '';
  const headers: Record<string, string> = {};
  const dataParts: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (i === 0 && a.toLowerCase() === 'curl') continue;
    if ((a === '-X' || a === '--request') && args[i + 1]) {
      method = args[++i].toUpperCase();
    } else if ((a === '-H' || a === '--header') && args[i + 1]) {
      const hStr = args[++i];
      const colon = hStr.indexOf(':');
      if (colon > 0) headers[hStr.slice(0, colon).trim()] = hStr.slice(colon + 1).trim();
    } else if ((a === '-d' || a === '--data' || a === '--data-raw' || a === '--data-binary') && args[i + 1]) {
      dataParts.push(args[++i]);
    } else if ((a === '-u' || a === '--user') && args[i + 1]) {
      const cred = args[++i];
      headers.Authorization = `Basic ${btoa(unescape(encodeURIComponent(cred)))}`;
    } else if (!a.startsWith('-') && !url) {
      url = a;
    } else if ((a === '--url') && args[i + 1]) {
      url = args[++i];
    }
  }
  if (!url) throw new Error('Could not find URL in cURL command');
  const body = dataParts.length ? dataParts.join('&') : undefined;
  if (!method) method = body !== undefined ? 'POST' : 'GET';
  return { url, method, headers, body };
}

export function curlToFetch(p: ParsedCurl): string {
  const opts: Record<string, unknown> = { method: p.method };
  if (Object.keys(p.headers).length) opts.headers = p.headers;
  if (p.body !== undefined) opts.body = p.body;
  return `const response = await fetch(${JSON.stringify(p.url)}, ${JSON.stringify(opts, null, 2)});\nconst data = await response.json();`;
}

export function curlToPython(p: ParsedCurl): string {
  const lines = ['import requests', ''];
  if (Object.keys(p.headers).length) lines.push(`headers = ${JSON.stringify(p.headers, null, 2)}`);
  if (p.body !== undefined) lines.push(`data = ${JSON.stringify(p.body)}`);
  const args = [JSON.stringify(p.url)];
  if (Object.keys(p.headers).length) args.push('headers=headers');
  if (p.body !== undefined) args.push('data=data');
  lines.push(`response = requests.${p.method.toLowerCase()}(${args.join(', ')})`);
  lines.push('print(response.text)');
  return lines.join('\n');
}

// --- HTML Entities ---
const NAMED_ENC: [RegExp, string][] = [
  [/&/g, '&amp;'],
  [/</g, '&lt;'],
  [/>/g, '&gt;'],
  [/"/g, '&quot;'],
  [/'/g, '&#39;'],
];
const NAMED_DEC: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00A0',
  copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', yen: '¥',
  mdash: '—', ndash: '–', hellip: '…', laquo: '«', raquo: '»', times: '×', divide: '÷',
};

export function encodeHtmlEntities(input: string, encodeNonAscii = false): string {
  let out = input;
  for (const [re, rep] of NAMED_ENC) out = out.replace(re, rep);
  if (encodeNonAscii) {
    out = Array.from(out)
      .map((ch) => {
        const cp = ch.codePointAt(0)!;
        return cp > 127 ? `&#${cp};` : ch;
      })
      .join('');
  }
  return out;
}

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z0-9]+);/g, (full, ent: string) => {
    if (ent.startsWith('#x') || ent.startsWith('#X')) {
      const cp = parseInt(ent.slice(2), 16);
      return Number.isFinite(cp) && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    if (ent.startsWith('#')) {
      const cp = parseInt(ent.slice(1), 10);
      return Number.isFinite(cp) && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    return NAMED_DEC[ent] ?? full;
  });
}

// --- Cron Parser & Next Runs ---
function expandCronField(field: string, min: number, max: number, names?: Record<string, number>): Set<number> {
  const res = new Set<number>();
  const norm = (tok: string): number => {
    const low = tok.toLowerCase();
    if (names && low in names) return names[low];
    if (!/^-?\d+$/.test(tok)) throw new Error(`Invalid cron token "${tok}"`);
    const v = Number(tok);
    if (v < min || v > max) throw new Error(`Value ${v} out of range [${min}, ${max}]`);
    return v;
  };
  for (const part of field.split(',')) {
    const [rangePart, stepPart] = part.trim().split('/');
    const step = stepPart !== undefined ? Number(stepPart) : 1;
    if (!Number.isInteger(step) || step <= 0) throw new Error(`Invalid step "/${stepPart}"`);
    if (rangePart === '*') {
      for (let v = min; v <= max; v += step) res.add(v);
    } else if (rangePart.includes('-')) {
      const [s, e] = rangePart.split('-');
      const a = norm(s);
      const b = norm(e);
      if (a > b) throw new Error(`Invalid range ${rangePart}`);
      for (let v = a; v <= b; v += step) res.add(v);
    } else {
      const start = norm(rangePart);
      if (stepPart !== undefined) {
        for (let v = start; v <= max; v += step) res.add(v);
      } else {
        res.add(start);
      }
    }
  }
  return res;
}

const MONTH_NAMES: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const DOW_NAMES: Record<string, number> = {
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
};

export function parseCronAndNextRuns(expr: string, count = 8, from = new Date()): {
  fields: [string, string, string, string, string];
  runs: Date[];
} {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) throw new Error('Cron must have 5 space-separated fields: minute hour day month weekday');
  const [fMin, fHour, fDom, fMon, fDow] = parts;
  const mins = expandCronField(fMin, 0, 59);
  const hours = expandCronField(fHour, 0, 23);
  const doms = expandCronField(fDom, 1, 31);
  const mons = expandCronField(fMon, 1, 12, MONTH_NAMES);
  const rawDows = expandCronField(fDow, 0, 7, DOW_NAMES);
  const dows = new Set(Array.from(rawDows).map((d) => (d === 7 ? 0 : d)));

  const domWild = fDom === '*';
  const dowWild = fDow === '*';

  const runs: Date[] = [];
  const cur = new Date(from.getTime());
  cur.setSeconds(0, 0);
  cur.setMinutes(cur.getMinutes() + 1);

  // Iterate at most ~400 days of minutes, jumping whole hours/days when non-matching for speed
  let guard = 0;
  const limit = 366 * 24 * 60 * 2;
  while (runs.length < count && guard < limit) {
    if (!mons.has(cur.getMonth() + 1)) {
      cur.setMonth(cur.getMonth() + 1, 1);
      cur.setHours(0, 0, 0, 0);
      guard += 24 * 60;
      continue;
    }
    const dayOk =
      domWild && dowWild ? true
      : domWild ? dows.has(cur.getDay())
      : dowWild ? doms.has(cur.getDate())
      : doms.has(cur.getDate()) || dows.has(cur.getDay());
    if (!dayOk) {
      cur.setDate(cur.getDate() + 1);
      cur.setHours(0, 0, 0, 0);
      guard += 24 * 60;
      continue;
    }
    if (!hours.has(cur.getHours())) {
      cur.setHours(cur.getHours() + 1, 0, 0, 0);
      guard += 60;
      continue;
    }
    if (mins.has(cur.getMinutes())) {
      runs.push(new Date(cur.getTime()));
    }
    cur.setMinutes(cur.getMinutes() + 1);
    guard++;
  }
  return { fields: [fMin, fHour, fDom, fMon, fDow], runs };
}
