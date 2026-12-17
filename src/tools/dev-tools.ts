import type { Tool } from '../types';
import { h, clear, copyText, download } from '../ui';
import { t, formatNumber } from '../i18n';
import {
  validateJsonSchema,
  inferJsonSchema,
  queryJsonPath,
  parseCurlCommand,
  curlToFetch,
  curlToPython,
  parseCronAndNextRuns,
} from '../formatters';

export const jsonSchemaValidator: Tool = {
  id: 'json-schema-validator',
  name: 'JSON Schema Validator',
  description: 'Validate JSON payloads against a JSON Schema or infer a starter schema automatically.',
  category: 'Developer',
  keywords: ['json', 'schema', 'validate', 'draft', 'properties', 'required', 'types'],
  icon: '✅',
  mount(root) {
    const sampleData = '{\n  "id": 42,\n  "email": "ada@example.com",\n  "tags": ["local", "private"]\n}';
    const sampleSchema = '{\n  "type": "object",\n  "required": ["id", "email"],\n  "properties": {\n    "id": { "type": "integer", "minimum": 1 },\n    "email": { "type": "string", "format": "email" },\n    "tags": { "type": "array", "items": { "type": "string" } }\n  }\n}';
    const dataIn = h('textarea', { class: 'code', style: 'min-height:20vh', spellcheck: 'false', value: sampleData });
    const schemaIn = h('textarea', { class: 'code', style: 'min-height:20vh', spellcheck: 'false', value: sampleSchema });
    const issuesEl = h('div', { class: 'results' });
    const status = h('div', { class: 'status', role: 'status' });

    const runValidate = () => {
      clear(issuesEl);
      let d: unknown;
      let sc: Record<string, unknown>;
      try { d = JSON.parse(dataIn.value); } catch { status.className = 'status bad'; status.textContent = t('t.jschema.badData'); return; }
      try {
        const parsed = JSON.parse(schemaIn.value);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
        sc = parsed as Record<string, unknown>;
      } catch {
        status.className = 'status bad';
        status.textContent = t('t.jschema.badSchema');
        return;
      }
      const errs = validateJsonSchema(d, sc);
      if (errs.length === 0) {
        status.className = 'status ok';
        status.textContent = t('t.jschema.valid');
      } else {
        status.className = 'status bad';
        status.textContent = t('t.jschema.invalidCount', { count: errs.length });
        for (const e of errs) {
          issuesEl.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, e.path), h('div', { class: 'item-meta' }, e.message)));
        }
      }
    };

    const runInfer = () => {
      try {
        const d = JSON.parse(dataIn.value);
        schemaIn.value = JSON.stringify(inferJsonSchema(d), null, 2);
        runValidate();
      } catch {
        status.className = 'status bad';
        status.textContent = t('t.jschema.badData');
      }
    };

    root.append(
      h('div', { class: 'two' },
        h('div', {}, h('h2', {}, 'JSON'), dataIn),
        h('div', {}, h('h2', {}, 'Schema'), schemaIn),
      ),
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: runValidate }, t('t.jschema.validate')),
        h('button', { class: 'btn', onClick: runInfer }, t('t.jschema.infer')),
        h('button', { class: 'btn ghost', onClick: () => void copyText(schemaIn.value, status) }, t('c.copy')),
      ),
      status,
      issuesEl,
    );
    runValidate();
  },
};

export const jsonpathTester: Tool = {
  id: 'jsonpath-tester',
  name: 'JSONPath Tester',
  description: 'Evaluate JSONPath expressions (wildcards, recursive descent, filters) against JSON live.',
  category: 'Developer',
  keywords: ['jsonpath', 'query', 'json', 'filter', 'extract', 'selector', 'jq'],
  icon: '🎯',
  mount(root) {
    const sample = JSON.stringify({
      store: {
        books: [
          { title: 'Clean Code', price: 32, category: 'tech' },
          { title: 'Dune', price: 14, category: 'scifi' },
          { title: 'Designing Data', price: 45, category: 'tech' },
        ],
      },
    }, null, 2);
    const exprIn = h('input', { type: 'text', class: 'field', value: '$.store.books[?(@.price > 20)].title', spellcheck: 'false', onInput: evalPath });
    const dataIn = h('textarea', { class: 'code', style: 'min-height:22vh', spellcheck: 'false', value: sample, onInput: evalPath });
    const out = h('textarea', { class: 'code', style: 'min-height:18vh', readonly: true, placeholder: t('c.result') });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      h('div', { class: 'panel controls' }, h('label', {}, 'JSONPath', exprIn)),
      dataIn,
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: evalPath }, t('t.jpath.run')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
        h('button', { class: 'btn ghost', onClick: () => out.value && download(new Blob([out.value], { type: 'application/json' }), 'jsonpath-result.json') }, t('c.download')),
      ),
      out,
      status,
    );

    function evalPath() {
      let data: unknown;
      try { data = JSON.parse(dataIn.value); } catch { status.className = 'status bad'; status.textContent = t('t.jschema.badData'); return; }
      try {
        const res = queryJsonPath(data, exprIn.value);
        out.value = JSON.stringify(res, null, 2);
        status.className = 'status ok';
        status.textContent = t('t.jpath.matches', { count: res.length });
      } catch (err) {
        out.value = '';
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      }
    }
    evalPath();
  },
};

export const curlConverter: Tool = {
  id: 'curl-converter',
  name: 'cURL to Fetch Converter',
  description: 'Parse cURL shell commands into JavaScript fetch(), Python requests, and structured HTTP parts.',
  category: 'Developer',
  keywords: ['curl', 'fetch', 'http', 'api', 'request', 'headers', 'python'],
  icon: '🔌',
  mount(root) {
    const sample = `curl -X POST https://api.example.com/v1/items \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer token123" \\\n  -d '{"name":"PocketKit","local":true}'`;
    const inp = h('textarea', { class: 'code', style: 'min-height:18vh', spellcheck: 'false', value: sample, onInput: convert });
    const targetSel = h('select', { onChange: convert },
      h('option', { value: 'fetch' }, 'JavaScript fetch()'),
      h('option', { value: 'python' }, 'Python requests'),
      h('option', { value: 'json' }, 'JSON Spec'),
    );
    const out = h('textarea', { class: 'code', style: 'min-height:20vh', readonly: true });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      inp,
      h('div', { class: 'row', style: 'margin:.6rem 0' },
        h('label', {}, t('c.format'), targetSel),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn primary', onClick: convert }, t('t.curl.convert')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
      ),
      out,
      status,
    );

    function convert() {
      try {
        const parsed = parseCurlCommand(inp.value);
        out.value = targetSel.value === 'python'
          ? curlToPython(parsed)
          : targetSel.value === 'json'
          ? JSON.stringify(parsed, null, 2)
          : curlToFetch(parsed);
        status.className = 'status ok';
        status.textContent = `${parsed.method} · ${parsed.url}`;
      } catch (err) {
        out.value = '';
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      }
    }
    convert();
  },
};

function b64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const jwtGenerator: Tool = {
  id: 'jwt-generator',
  name: 'JWT Generator',
  description: 'Create and sign HS256, HS384, or HS512 JSON Web Tokens locally using Web Crypto HMAC.',
  category: 'Developer',
  keywords: ['jwt', 'token', 'sign', 'hs256', 'hs512', 'hmac', 'auth', 'bearer'],
  icon: '🗝️',
  mount(root) {
    const now = Math.floor(Date.now() / 1000);
    const algSel = h('select', {},
      h('option', { value: 'SHA-256', 'data-alg': 'HS256' }, 'HS256 (HMAC-SHA256)'),
      h('option', { value: 'SHA-384', 'data-alg': 'HS384' }, 'HS384 (HMAC-SHA384)'),
      h('option', { value: 'SHA-512', 'data-alg': 'HS512' }, 'HS512 (HMAC-SHA512)'),
    );
    const secretIn = h('input', { type: 'text', class: 'field', value: 'my-super-secret-signing-key', spellcheck: 'false' });
    const payloadIn = h('textarea', {
      class: 'code',
      style: 'min-height:18vh',
      spellcheck: 'false',
      value: JSON.stringify({ sub: '1234567890', name: 'PocketKit User', iat: now, exp: now + 3600 }, null, 2),
    });
    const out = h('textarea', { class: 'code', style: 'min-height:14vh', readonly: true, placeholder: t('c.result') });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.jwtGen.alg'), algSel),
        h('label', {}, t('t.jwtGen.secret'), secretIn),
      ),
      payloadIn,
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: () => void sign() }, t('t.jwtGen.sign')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
      ),
      out,
      status,
    );

    async function sign() {
      let payloadObj: unknown;
      try { payloadObj = JSON.parse(payloadIn.value); } catch { status.className = 'status bad'; status.textContent = t('t.jschema.badData'); return; }
      if (!secretIn.value) { status.className = 'status bad'; status.textContent = t('t.jwtGen.needSecret'); return; }
      try {
        const algOpt = algSel.selectedOptions[0];
        const algName = algOpt?.getAttribute('data-alg') ?? 'HS256';
        const hash = algSel.value;
        const enc = new TextEncoder();
        const headerPart = b64Url(enc.encode(JSON.stringify({ alg: algName, typ: 'JWT' })));
        const payloadPart = b64Url(enc.encode(JSON.stringify(payloadObj)));
        const signingInput = `${headerPart}.${payloadPart}`;
        const key = await crypto.subtle.importKey('raw', enc.encode(secretIn.value), { name: 'HMAC', hash }, false, ['sign']);
        const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(signingInput)));
        out.value = `${signingInput}.${b64Url(sig)}`;
        status.className = 'status ok';
        status.textContent = `${t('c.done')} · ${algName}`;
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      }
    }
    void sign();
  },
};

export const cronBuilder: Tool = {
  id: 'cron-builder',
  name: 'Cron Expression Builder',
  description: 'Build, validate, and preview the next scheduled run times for 5-field cron expressions.',
  category: 'Developer',
  keywords: ['cron', 'crontab', 'schedule', 'timer', 'interval', 'builder', 'next runs'],
  icon: '⏱️',
  mount(root) {
    const fMin = h('input', { type: 'text', class: 'field', value: '*/15', onInput: syncFromFields });
    const fHour = h('input', { type: 'text', class: 'field', value: '*', onInput: syncFromFields });
    const fDom = h('input', { type: 'text', class: 'field', value: '*', onInput: syncFromFields });
    const fMon = h('input', { type: 'text', class: 'field', value: '*', onInput: syncFromFields });
    const fDow = h('input', { type: 'text', class: 'field', value: '1-5', onInput: syncFromFields });
    const exprIn = h('input', { type: 'text', class: 'field code', value: '*/15 * * * 1-5', onInput: syncFromExpr });
    const runsList = h('div', { class: 'results' });
    const status = h('div', { class: 'status', role: 'status' });

    const presets: [string, string][] = [
      [t('t.cron.everyMin'), '* * * * *'],
      [t('t.cron.hourly'), '0 * * * *'],
      [t('t.cron.dailyMidnight'), '0 0 * * *'],
      [t('t.cron.weekdays9'), '0 9 * * 1-5'],
      [t('t.cron.monthly1'), '0 0 1 * *'],
    ];

    root.append(
      h('div', { class: 'seg', style: 'flex-wrap:wrap;margin-bottom:.6rem' },
        ...presets.map(([lbl, val]) => h('button', { class: 'chip', onClick: () => { exprIn.value = val; syncFromExpr(); } }, lbl)),
      ),
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.cron.minute'), fMin),
        h('label', {}, t('t.cron.hour'), fHour),
        h('label', {}, t('t.cron.dayMonth'), fDom),
        h('label', {}, t('t.cron.month'), fMon),
        h('label', {}, t('t.cron.weekday'), fDow),
      ),
      h('div', { class: 'panel row' },
        exprIn,
        h('button', { class: 'btn', onClick: () => void copyText(exprIn.value, status) }, t('c.copy')),
      ),
      status,
      h('h2', { style: 'margin-top:.8rem' }, t('t.cron.nextRuns')),
      runsList,
    );

    function syncFromFields() {
      exprIn.value = [fMin.value.trim() || '*', fHour.value.trim() || '*', fDom.value.trim() || '*', fMon.value.trim() || '*', fDow.value.trim() || '*'].join(' ');
      evaluate();
    }
    function syncFromExpr() {
      const parts = exprIn.value.trim().split(/\s+/);
      if (parts.length === 5) {
        [fMin.value, fHour.value, fDom.value, fMon.value, fDow.value] = parts;
      }
      evaluate();
    }
    function evaluate() {
      clear(runsList);
      try {
        const res = parseCronAndNextRuns(exprIn.value, 8);
        status.className = 'status ok';
        status.textContent = t('t.cron.validRuns', { count: res.runs.length });
        res.runs.forEach((d, idx) => {
          runsList.append(
            h('div', { class: 'item' },
              h('div', { class: 'item-name' }, `#${formatNumber(idx + 1)} · ${d.toLocaleString()}`),
              h('div', { class: 'item-meta' }, d.toISOString()),
            ),
          );
        });
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      }
    }
    evaluate();
  },
};
