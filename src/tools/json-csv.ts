import type { Tool } from '../types';
import { h, copyText, download } from '../ui';
import { t } from '../i18n';

export function parseCsv(s: string, sep = ','): string[][] {
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); } return rows.filter((r) => r.some((x) => x !== ''));
}
export const csvCell = (v: unknown): string => { const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const cell = csvCell;

export const jsonCsv: Tool = {
  id: 'json-csv', name: 'JSON ↔ CSV', description: 'Convert between JSON arrays and CSV spreadsheets.', category: 'Data',
  keywords: ['json', 'csv', 'convert', 'spreadsheet', 'table', 'excel', 'data'], icon: '🔁',
  mount(root) {
    const inp = h('textarea', { class: 'code', style: 'min-height:20vh', spellcheck: 'false', placeholder: t('t.jcsv.ph') }), out = h('textarea', { class: 'code', style: 'min-height:20vh', readonly: true, placeholder: t('c.result') });
    const status = h('div', { class: 'status', role: 'status' }), bad = (m: string) => { status.className = 'status bad'; status.textContent = m; };
    const toCsv = () => { try {
      const d = JSON.parse(inp.value); const arr: Record<string, unknown>[] = Array.isArray(d) ? d : [d];
      if (!arr.every((o) => o && typeof o === 'object' && !Array.isArray(o))) return bad(t('t.jcsv.mustArray'));
      const keys = [...new Set(arr.flatMap((o) => Object.keys(o)))]; out.value = [keys.map(cell).join(','), ...arr.map((o) => keys.map((k) => cell(o[k])).join(','))].join('\n');
      status.className = 'status ok'; status.textContent = t('t.jcsv.rowsCols', { rows: arr.length, cols: keys.length }); } catch { bad(t('t.jcsv.badJson')); } };
    const toJson = () => { const rows = parseCsv(inp.value); if (rows.length < 2) return bad(t('t.jcsv.needHeader'));
      const [hd, ...rest] = rows; out.value = JSON.stringify(rest.map((r) => Object.fromEntries(hd.map((k, i) => [k, r[i] ?? '']))), null, 2); status.className = 'status ok'; status.textContent = t('t.jcsv.objects', { count: rest.length }); };
    root.append(inp, h('div', { class: 'toolbar', style: 'margin-top:.6rem' }, h('button', { class: 'btn primary', onClick: toCsv }, 'JSON → CSV'), h('button', { class: 'btn primary', onClick: toJson }, 'CSV → JSON')), out,
      h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => void copyText(out.value, status) }, t('c.copy')), h('button', { class: 'btn ghost', onClick: () => out.value && download(new Blob([out.value]), out.value.trim().startsWith('[') ? 'data.json' : 'data.csv') }, t('c.download'))), status);
  },
};
