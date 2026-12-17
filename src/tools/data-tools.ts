import type { Tool } from '../types';
import { h, clear, dropzone, copyText, download } from '../ui';
import { parseCsv, csvCell } from './json-csv';
import { deduplicateLines, deduplicateRows, computeStats, generateDataset, type GenFieldType } from '../data-engines';
import { t, formatNumber } from '../i18n';

export const dataDeduplicator: Tool = {
  id: 'data-deduplicator',
  name: 'Data Deduplicator',
  description: 'Remove duplicate records from CSV tables, JSON arrays, or line lists by key or whole row.',
  category: 'Data',
  keywords: ['deduplicate', 'unique', 'duplicate', 'csv', 'json', 'clean', 'rows'],
  icon: '🧹',
  mount(root) {
    const modeSel = h('select', { onChange: updateKeySelect },
      h('option', { value: 'csv' }, 'CSV'),
      h('option', { value: 'json' }, 'JSON'),
      h('option', { value: 'lines' }, t('t.dedup.lines')),
    );
    const keyIn = h('input', { type: 'text', class: 'field', placeholder: t('t.dedup.keyPh') });
    const caseIn = h('input', { type: 'checkbox', checked: true });
    const lastIn = h('input', { type: 'checkbox' });
    const inp = h('textarea', {
      class: 'code',
      style: 'min-height:18vh',
      spellcheck: 'false',
      placeholder: 'id,email\n1,a@example.com\n2,b@example.com\n3,a@example.com',
    });
    const out = h('textarea', { class: 'code', style: 'min-height:18vh', readonly: true, placeholder: t('c.result') });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      dropzone({
        accept: '.csv,.json,.txt,text/plain,text/csv,application/json',
        multiple: false,
        title: t('t.dedup.dropTitle'),
        onFiles: (files) => void files[0].text().then((txt) => { inp.value = txt; run(); }),
      }),
      h('div', { class: 'panel controls' },
        h('label', {}, t('c.format'), modeSel),
        h('label', {}, t('t.dedup.keyLabel'), keyIn),
        h('label', { class: 'checks' }, h('span', {}, caseIn, t('t.dedup.caseSensitive'))),
        h('label', { class: 'checks' }, h('span', {}, lastIn, t('t.dedup.keepLast'))),
      ),
      inp,
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: run }, t('t.dedup.run')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
        h('button', { class: 'btn ghost', onClick: () => out.value && download(new Blob([out.value], { type: 'text/plain' }), `deduplicated.${modeSel.value === 'json' ? 'json' : modeSel.value === 'csv' ? 'csv' : 'txt'}`) }, t('c.download')),
      ),
      out,
      status,
    );

    function updateKeySelect() {
      keyIn.disabled = modeSel.value === 'lines';
    }

    function run() {
      if (!inp.value.trim()) { status.className = 'status bad'; status.textContent = t('t.devFmt.empty'); return; }
      const cs = caseIn.checked;
      const kl = lastIn.checked;
      if (modeSel.value === 'lines') {
        const lines = inp.value.replace(/\r\n/g, '\n').split('\n').filter((x) => x.length > 0);
        const { kept, removed } = deduplicateLines(lines, cs, kl);
        out.value = kept.join('\n');
        status.className = 'status ok';
        status.textContent = t('t.dedup.summary', { kept: kept.length, removed });
        return;
      }
      if (modeSel.value === 'csv') {
        const rows = parseCsv(inp.value);
        if (!rows.length) { status.className = 'status bad'; status.textContent = t('t.devFmt.empty'); return; }
        let keyIdx: number | 'all' = 'all';
        const keyTxt = keyIn.value.trim();
        if (keyTxt) {
          const byName = rows[0].findIndex((hCell) => hCell.trim().toLowerCase() === keyTxt.toLowerCase());
          keyIdx = byName >= 0 ? byName : Math.max(0, Number(keyTxt) || 0);
        }
        const { kept, removed } = deduplicateRows(rows, keyIdx, cs, kl);
        out.value = kept.map((r) => r.map(csvCell).join(',')).join('\n');
        status.className = 'status ok';
        status.textContent = t('t.dedup.summary', { kept: Math.max(0, kept.length - 1), removed });
        return;
      }
      try {
        const arr = JSON.parse(inp.value);
        if (!Array.isArray(arr)) throw new Error('JSON must be an array');
        const ordered = kl ? [...arr].reverse() : arr;
        const keyProp = keyIn.value.trim();
        const seen = new Set<string>();
        const kept: unknown[] = [];
        for (const item of ordered) {
          const raw = keyProp && item && typeof item === 'object' ? String((item as Record<string, unknown>)[keyProp] ?? '') : JSON.stringify(item);
          const k = cs ? raw : raw.toLowerCase();
          if (!seen.has(k)) { seen.add(k); kept.push(item); }
        }
        if (kl) kept.reverse();
        out.value = JSON.stringify(kept, null, 2);
        status.className = 'status ok';
        status.textContent = t('t.dedup.summary', { kept: kept.length, removed: arr.length - kept.length });
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      }
    }
  },
};

export const statsCalculator: Tool = {
  id: 'stats-calculator',
  name: 'Statistics Calculator',
  description: 'Calculate mean, median, mode, standard deviation, variance, and quartiles from any dataset.',
  category: 'Data',
  keywords: ['statistics', 'mean', 'median', 'mode', 'std dev', 'variance', 'quartiles', 'data'],
  icon: '📉',
  mount(root) {
    const inp = h('textarea', {
      class: 'code',
      style: 'min-height:14vh',
      spellcheck: 'false',
      value: '12, 15, 18, 22, 22, 25, 31, 35, 42',
      onInput: calc,
    });
    const resEl = h('div', { class: 'results' });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      inp,
      resEl,
      status,
    );

    function calc() {
      clear(resEl);
      const tokens = inp.value.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) ?? [];
      const nums = tokens.map(Number).filter(Number.isFinite);
      if (!nums.length) {
        status.className = 'status bad';
        status.textContent = t('t.stats.empty');
        return;
      }
      const s = computeStats(nums);
      const fmt = (v: number) => formatNumber(v, { maximumFractionDigits: 4 });
      const rows: [string, string][] = [
        [t('t.stats.count'), formatNumber(s.count)],
        [t('t.stats.sum'), fmt(s.sum)],
        [t('t.stats.mean'), fmt(s.mean)],
        [t('t.stats.median'), fmt(s.median)],
        [t('t.stats.mode'), s.modes.length ? s.modes.map(fmt).join(', ') : '—'],
        [t('t.stats.minMax'), `${fmt(s.min)} / ${fmt(s.max)} (${fmt(s.range)})`],
        [t('t.stats.sampleStd'), fmt(s.sampleStdDev)],
        [t('t.stats.popStd'), fmt(s.popStdDev)],
        [t('t.stats.variance'), fmt(s.popVariance)],
        [t('t.stats.quartiles'), `Q1 ${fmt(s.q1)} · Q3 ${fmt(s.q3)} · IQR ${fmt(s.iqr)}`],
      ];
      rows.forEach(([k, v]) => resEl.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, k), h('div', { class: 'item-meta' }, v))));
      status.className = 'status ok';
      status.textContent = `${t('c.done')} · ${formatNumber(s.count)}`;
    }
    calc();
  },
};

export const dataGenerator: Tool = {
  id: 'data-generator',
  name: 'Data Generator',
  description: 'Generate realistic test datasets (names, emails, UUIDs, prices, dates) as JSON, CSV, or SQL.',
  category: 'Data',
  keywords: ['data generator', 'mock data', 'fake data', 'csv', 'json', 'sql', 'seed'],
  icon: '🎲',
  mount(root) {
    const schema: { name: string; type: GenFieldType }[] = [
      { name: 'id', type: 'id' },
      { name: 'full_name', type: 'fullName' },
      { name: 'email', type: 'email' },
      { name: 'country', type: 'country' },
      { name: 'amount', type: 'price' },
      { name: 'status', type: 'status' },
    ];
    const TYPES: GenFieldType[] = ['id', 'uuid', 'fullName', 'email', 'phone', 'date', 'country', 'city', 'boolean', 'integer', 'price', 'status'];

    const countIn = h('input', { type: 'number', class: 'field', min: '1', max: '5000', value: '25' });
    const fmtSel = h('select', {},
      h('option', { value: 'json' }, 'JSON'),
      h('option', { value: 'csv' }, 'CSV'),
      h('option', { value: 'sql' }, 'SQL INSERT'),
    );
    const fieldsBox = h('div', { class: 'results' });
    const out = h('textarea', { class: 'code', style: 'min-height:24vh', readonly: true });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.dgen.rows'), countIn),
        h('label', {}, t('c.format'), fmtSel),
      ),
      fieldsBox,
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn', onClick: () => { schema.push({ name: `col_${schema.length + 1}`, type: 'uuid' }); paintFields(); } }, t('t.dgen.addCol')),
        h('button', { class: 'btn primary', onClick: generate }, t('t.dgen.generate')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
        h('button', { class: 'btn ghost', onClick: () => out.value && download(new Blob([out.value], { type: 'text/plain' }), `dataset.${fmtSel.value}`) }, t('c.download')),
      ),
      out,
      status,
    );

    function paintFields() {
      clear(fieldsBox);
      schema.forEach((f, idx) => {
        const nameIn = h('input', { type: 'text', class: 'field', value: f.name, onInput: () => { f.name = nameIn.value; } });
        const typeSel = h('select', { onChange: () => { f.type = typeSel.value as GenFieldType; } },
          ...TYPES.map((tp) => h('option', { value: tp, selected: tp === f.type }, tp)),
        );
        const rm = h('button', { class: 'icon-btn', 'aria-label': t('c.remove'), disabled: schema.length <= 1, onClick: () => { schema.splice(idx, 1); paintFields(); } }, '✕');
        fieldsBox.append(h('div', { class: 'item' }, nameIn, typeSel, rm));
      });
    }

    function generate() {
      const n = Math.max(1, Math.min(5000, Math.round(Number(countIn.value) || 25)));
      const rows = generateDataset(schema, n);
      const keys = schema.map((f) => f.name.trim() || f.type);
      if (fmtSel.value === 'csv') {
        out.value = [keys.map(csvCell).join(','), ...rows.map((r) => keys.map((k) => csvCell(r[k])).join(','))].join('\n');
      } else if (fmtSel.value === 'sql') {
        const sqlVal = (v: unknown) => typeof v === 'string' ? `'${v.replace(/'/g, "''")}'` : String(v);
        const tuples = rows.map((r) => `(${keys.map((k) => sqlVal(r[k])).join(', ')})`).join(',\n');
        out.value = `INSERT INTO records (${keys.join(', ')}) VALUES\n${tuples};`;
      } else {
        out.value = JSON.stringify(rows, null, 2);
      }
      status.className = 'status ok';
      status.textContent = `${t('c.done')} · ${formatNumber(rows.length)}`;
    }

    paintFields();
    generate();
  },
};
