import type { Tool } from '../types';
import { h, download, formatBytes } from '../ui';
import { t } from '../i18n';

const SAMPLE = `{"name":"Pocketkit","tools":["image-compress","pdf-merge","json-studio"],"private":true,"stats":{"files_uploaded":0}}`;

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortKeys(o[k])]));
  }
  return v;
}

function lineCol(text: string, pos: number): { line: number; col: number } {
  const before = text.slice(0, Math.max(0, pos));
  const lines = before.split('\n');
  return { line: lines.length, col: lines[lines.length - 1].length + 1 };
}

// Newer engines no longer include the error position in JSON.parse messages,
// so this small scanner finds the first syntax error itself.
function locateError(text: string): { pos: number; what: string } | null {
  const n = text.length;
  let i = 0;
  class Fail {
    constructor(
      public pos: number,
      public what: string,
    ) {}
  }
  const fail = (what?: string): never => {
    throw new Fail(i, what ?? (i >= n ? t('t.json.endOfInput') : t('t.json.unexpectedChar', { ch: JSON.stringify(text[i]) })));
  };
  const ws = () => {
    while (i < n && (text[i] === ' ' || text[i] === '\n' || text[i] === '\r' || text[i] === '\t')) i++;
  };
  const str = () => {
    i++;
    while (i < n) {
      const c = text[i];
      if (c === '"') {
        i++;
        return;
      }
      if (c === '\\') {
        i++;
        const e = text[i];
        if (e !== undefined && '"\\/bfnrt'.includes(e)) {
          i++;
          continue;
        }
        if (e === 'u' && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 1, i + 5))) {
          i += 5;
          continue;
        }
        fail(t('t.json.badEscape'));
      }
      if (c < ' ') fail(t('t.json.ctrlChar'));
      i++;
    }
    fail(t('t.json.unterminated'));
  };
  const num = () => {
    const re = /-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/y;
    re.lastIndex = i;
    const m = re.exec(text);
    if (!m) fail(t('t.json.invalidNum'));
    else i += m[0].length;
  };
  const value = (): void => {
    ws();
    const c = text[i];
    if (c === '{') {
      i++;
      ws();
      if (text[i] === '}') {
        i++;
        return;
      }
      for (;;) {
        ws();
        if (text[i] !== '"') fail();
        str();
        ws();
        if (text[i] !== ':') fail();
        i++;
        value();
        ws();
        if (text[i] === ',') {
          i++;
          continue;
        }
        if (text[i] === '}') {
          i++;
          return;
        }
        fail();
      }
    } else if (c === '[') {
      i++;
      ws();
      if (text[i] === ']') {
        i++;
        return;
      }
      for (;;) {
        value();
        ws();
        if (text[i] === ',') {
          i++;
          continue;
        }
        if (text[i] === ']') {
          i++;
          return;
        }
        fail();
      }
    } else if (c === '"') str();
    else if (c === '-' || (c >= '0' && c <= '9')) num();
    else if (text.startsWith('true', i)) i += 4;
    else if (text.startsWith('false', i)) i += 5;
    else if (text.startsWith('null', i)) i += 4;
    else fail();
  };
  try {
    value();
    ws();
    if (i < n) fail(t('t.json.trailing'));
    return null;
  } catch (e) {
    if (e instanceof Fail) return { pos: e.pos, what: e.what };
    return null;
  }
}

function describeError(text: string, err: unknown): string {
  const loc = locateError(text);
  if (loc) {
    const { line, col } = lineCol(text, loc.pos);
    return t('t.json.errAt', { line, col, what: loc.what });
  }
  const msg = err instanceof Error ? err.message : String(err);
  const lc = /line (\d+) column (\d+)/.exec(msg);
  if (lc) return t('t.json.errAtMsg', { line: lc[1], col: lc[2], msg });
  const pos = /position (\d+)/.exec(msg);
  if (pos) {
    const { line, col } = lineCol(text, Number(pos[1]));
    return t('t.json.errAtMsg', { line, col, msg });
  }
  return t('t.json.errMsg', { msg });
}

export const jsonStudio: Tool = {
  id: 'json-studio',
  name: 'JSON Studio',
  description: 'Format, minify, validate and sort JSON, with exact error positions.',
  category: 'Developer',
  keywords: ['json', 'format', 'pretty', 'minify', 'validate', 'beautify', 'sort keys', 'lint'],
  icon: '🧩',
  mount(root) {
    let indent: string | number = 2;
    let timer: number | undefined;

    const status = h('div', { class: 'status', role: 'status' });
    const input = h('textarea', {
      class: 'code',
      spellcheck: 'false',
      autocapitalize: 'off',
      placeholder: t('t.json.ph'),
      rows: '16',
      onInput: () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(validate, 200);
      },
    });

    const indentSel = h(
      'select',
      {
        onChange: (e: Event) => {
          const v = (e.target as HTMLSelectElement).value;
          indent = v === 'tab' ? '\t' : Number(v);
        },
      },
      h('option', { value: '2' }, t('t.json.s2')),
      h('option', { value: '4' }, t('t.json.s4')),
      h('option', { value: 'tab' }, t('t.json.tab')),
    );

    root.append(
      h(
        'div',
        { class: 'toolbar' },
        h('button', { class: 'btn primary', onClick: () => transform((v) => JSON.stringify(v, null, indent)) }, t('t.json.format')),
        h('button', { class: 'btn', onClick: () => transform((v) => JSON.stringify(v)) }, t('t.json.minify')),
        h('button', { class: 'btn', onClick: () => transform((v) => JSON.stringify(sortKeys(v), null, indent)) }, t('t.json.sort')),
        indentSel,
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn ghost', onClick: () => void copy() }, t('c.copy')),
        h('button', { class: 'btn ghost', onClick: save }, t('c.download')),
        h('button', { class: 'btn ghost', onClick: () => set(SAMPLE) }, t('t.json.sample')),
        h('button', { class: 'btn ghost', onClick: () => set('') }, t('c.clear')),
      ),
      input,
      status,
    );

    function set(text: string) {
      input.value = text;
      validate();
    }

    function validate() {
      const text = input.value;
      if (!text.trim()) {
        status.className = 'status';
        status.textContent = '';
        return;
      }
      try {
        const v = JSON.parse(text);
        const kind = Array.isArray(v) ? t('t.json.arrayKind', { count: v.length }) : v === null ? 'null' : typeof v;
        status.className = 'status ok';
        status.textContent = t('t.json.valid', { kind, size: formatBytes(new TextEncoder().encode(text).length) });
      } catch (err) {
        status.className = 'status bad';
        status.textContent = describeError(text, err);
      }
    }

    function transform(fn: (v: unknown) => string) {
      try {
        input.value = fn(JSON.parse(input.value));
        validate();
      } catch (err) {
        status.className = 'status bad';
        status.textContent = describeError(input.value, err);
      }
    }

    async function copy() {
      try {
        await navigator.clipboard.writeText(input.value);
        status.className = 'status ok';
        status.textContent = t('ui.copied');
      } catch {
        input.select();
        status.className = 'status';
        status.textContent = t('t.json.selectCopy');
      }
    }

    function save() {
      if (!input.value.trim()) return;
      download(new Blob([input.value], { type: 'application/json' }), 'data.json');
    }

    return () => window.clearTimeout(timer);
  },
};
