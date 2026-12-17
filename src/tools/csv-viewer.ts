import type { Tool } from '../types';
import { h, clear, copyText, download, dropzone } from '../ui';
import { parseCsv, csvCell } from './json-csv';
import { t, formatNumber } from '../i18n';

export function createTableViewer(defaultExportName: string) {
  let rawRows: string[][] = [];
  let hasHeader = true;
  let sortCol = -1;
  let sortAsc = true;
  let filterText = '';

  const searchInp = h('input', { class: 'field', type: 'search', placeholder: t('t.tbl.searchPh') });
  const headerChk = h('input', { type: 'checkbox', checked: true });
  const meta = h('div', { class: 'muted', style: 'font-size:.86rem' });
  const status = h('div', { class: 'status', role: 'status' });
  const wrap = h('div', { class: 'tbl-wrap', hidden: true });
  const table = h('table', { class: 'tbl' });
  wrap.append(table);

  function getHeaderAndBody(): { headers: string[]; body: string[][] } {
    if (!rawRows.length) return { headers: [], body: [] };
    const colCount = Math.max(...rawRows.map((r) => r.length));
    const norm = rawRows.map((r) => Array.from({ length: colCount }, (_, i) => r[i] ?? ''));
    if (hasHeader) {
      return { headers: norm[0], body: norm.slice(1) };
    }
    return {
      headers: Array.from({ length: colCount }, (_, i) => `Col ${i + 1}`),
      body: norm,
    };
  }

  function getFilteredAndSorted(): { headers: string[]; rows: string[][] } {
    const { headers, body } = getHeaderAndBody();
    const q = filterText.trim().toLowerCase();
    let rows = q ? body.filter((r) => r.some((cell) => cell.toLowerCase().includes(q))) : body.slice();
    if (sortCol >= 0 && sortCol < headers.length) {
      rows.sort((a, b) => {
        const av = a[sortCol] ?? '';
        const bv = b[sortCol] ?? '';
        const an = Number(av);
        const bn = Number(bv);
        const cmp = av !== '' && bv !== '' && !Number.isNaN(an) && !Number.isNaN(bn)
          ? an - bn
          : av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
        return sortAsc ? cmp : -cmp;
      });
    }
    return { headers, rows };
  }

  function paint() {
    clear(table);
    const totalBody = hasHeader ? Math.max(0, rawRows.length - 1) : rawRows.length;
    if (!rawRows.length) {
      wrap.hidden = true;
      meta.textContent = '';
      return;
    }
    wrap.hidden = false;
    const { headers, rows } = getFilteredAndSorted();
    meta.textContent = t('t.tbl.stats', {
      shown: formatNumber(rows.length),
      total: formatNumber(totalBody),
      cols: formatNumber(headers.length),
    });

    const thead = h('thead');
    const trHead = h('tr');
    headers.forEach((hd, colIdx) => {
      const arrow = sortCol === colIdx ? (sortAsc ? ' ▲' : ' ▼') : '';
      const th = h('th', {
        title: t('t.tbl.sortHint'),
        onClick: () => {
          if (sortCol === colIdx) sortAsc = !sortAsc;
          else { sortCol = colIdx; sortAsc = true; }
          paint();
        },
      }, `${hd}${arrow}`);
      trHead.append(th);
    });
    thead.append(trHead);

    const tbody = h('tbody');
    const visible = rows.slice(0, 500);
    visible.forEach((r) => {
      const tr = h('tr');
      r.forEach((val) => tr.append(h('td', { title: val }, val)));
      tbody.append(tr);
    });
    table.append(thead, tbody);
  }

  searchInp.addEventListener('input', () => { filterText = searchInp.value; paint(); });
  headerChk.addEventListener('change', () => { hasHeader = headerChk.checked; sortCol = -1; paint(); });

  const controls = h(
    'div',
    { class: 'row', style: 'margin-top:.75rem;align-items:center' },
    searchInp,
    h('label', { class: 'checks', style: 'flex:none;display:inline-flex;align-items:center;gap:6px' }, headerChk, t('t.tbl.hasHeader')),
  );

  const actions = h(
    'div',
    { class: 'row' },
    h('button', {
      class: 'btn primary',
      type: 'button',
      onClick: () => {
        const { headers, rows } = getFilteredAndSorted();
        if (!headers.length) return;
        const lines = [...(hasHeader ? [headers] : []), ...rows].map((r) => r.map(csvCell).join(','));
        download(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }), defaultExportName);
      },
    }, t('t.tbl.exportCsv')),
    h('button', {
      class: 'btn secondary',
      type: 'button',
      onClick: () => {
        const { headers, rows } = getFilteredAndSorted();
        if (!headers.length) return;
        const json = JSON.stringify(rows.map((r) => Object.fromEntries(headers.map((k, i) => [k, r[i] ?? '']))), null, 2);
        void copyText(json, status);
      },
    }, t('t.tbl.copyJson')),
  );

  const container = h('div', {}, controls, h('div', { style: 'margin-top:6px' }, meta), wrap, actions, status);

  return {
    element: container,
    setRows(rows: string[][]) {
      rawRows = rows;
      sortCol = -1;
      filterText = '';
      searchInp.value = '';
      paint();
    },
    setStatus(msg: string, bad = false) {
      status.className = `status ${bad ? 'bad' : 'ok'}`;
      status.textContent = msg;
    },
  };
}

function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/)[0] ?? '';
  const candidates = [',', ';', '\t', '|'];
  let best = ',', bestCount = 0;
  for (const sep of candidates) {
    const count = first.split(sep).length - 1;
    if (count > bestCount) { bestCount = count; best = sep; }
  }
  return best;
}

export const csvViewer: Tool = {
  id: 'csv-viewer',
  name: 'CSV Viewer',
  description: 'Inspect, search, sort, and export CSV or TSV files cleanly in your browser.',
  category: 'Data',
  keywords: ['csv', 'tsv', 'table', 'viewer', 'spreadsheet', 'sort', 'filter', 'data'],
  icon: '📋',
  mount(root) {
    const viewer = createTableViewer('filtered.csv');
    const delimSel = h(
      'select',
      { class: 'field', style: 'width:auto', onChange: parseInput },
      h('option', { value: 'auto' }, t('t.csv.auto')),
      h('option', { value: ',' }, ','),
      h('option', { value: ';' }, ';'),
      h('option', { value: '\t' }, 'Tab'),
      h('option', { value: '|' }, '|'),
    );
    const ta = h('textarea', { class: 'code', style: 'min-height:16vh', spellcheck: 'false', placeholder: t('t.csv.ph'), onInput: parseInput }, t('t.csv.sample'));

    function parseInput() {
      const txt = ta.value;
      const sep = delimSel.value === 'auto' ? detectDelimiter(txt) : delimSel.value;
      viewer.setRows(parseCsv(txt, sep));
    }

    const drop = dropzone({
      accept: '.csv,.tsv,.txt,text/csv,text/tab-separated-values',
      multiple: false,
      title: t('t.csv.dropTitle'),
      onFiles: async (files) => {
        ta.value = await files[0].text();
        parseInput();
      },
    });

    root.append(
      drop,
      h('div', { class: 'toolbar', style: 'margin-top:.75rem' }, h('label', { style: 'display:inline-flex;align-items:center;gap:8px' }, t('t.csv.delim'), delimSel), h('button', { class: 'btn small ghost', type: 'button', onClick: () => { ta.value = ''; parseInput(); } }, t('c.clear'))),
      ta,
      viewer.element,
    );
    parseInput();
  },
};
