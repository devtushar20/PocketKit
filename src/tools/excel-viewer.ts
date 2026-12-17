import type { Tool } from '../types';
import { h, clear, dropzone } from '../ui';
import { readZipEntries } from '../zip';
import { parseCsv } from './json-csv';
import { createTableViewer } from './csv-viewer';
import { t, formatNumber } from '../i18n';

export interface SheetData {
  name: string;
  rows: string[][];
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[0-9]/g, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function parseXml(bytes: Uint8Array): Document {
  return new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
}

function resolveZipPath(base: string, target: string): string {
  const cleaned = target.replace(/^\/+/, '');
  if (cleaned.startsWith('xl/')) return cleaned;
  const parts = base.split('/').slice(0, -1);
  for (const seg of cleaned.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

export async function parseXlsx(buffer: ArrayBuffer): Promise<SheetData[]> {
  const entries = await readZipEntries(buffer);
  const wbBytes = entries.get('xl/workbook.xml');
  if (!wbBytes) throw new Error(t('t.xlsx.badFile'));

  const sharedStrings: string[] = [];
  const ssBytes = entries.get('xl/sharedStrings.xml');
  if (ssBytes) {
    const ssDoc = parseXml(ssBytes);
    ssDoc.querySelectorAll('si').forEach((si) => {
      const text = Array.from(si.querySelectorAll('t')).map((el) => el.textContent ?? '').join('');
      sharedStrings.push(text);
    });
  }

  const rels = new Map<string, string>();
  const relBytes = entries.get('xl/_rels/workbook.xml.rels');
  if (relBytes) {
    const relDoc = parseXml(relBytes);
    relDoc.querySelectorAll('Relationship').forEach((rel) => {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target) rels.set(id, resolveZipPath('xl/workbook.xml', target));
    });
  }

  const wbDoc = parseXml(wbBytes);
  const sheets: SheetData[] = [];
  const sheetNodes = Array.from(wbDoc.querySelectorAll('sheet'));

  sheetNodes.forEach((sn, idx) => {
    const name = sn.getAttribute('name') || `Sheet ${idx + 1}`;
    const rid = sn.getAttribute('r:id') || sn.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const path = (rid && rels.get(rid)) || `xl/worksheets/sheet${idx + 1}.xml`;
    const wsBytes = entries.get(path);
    if (!wsBytes) return;

    const wsDoc = parseXml(wsBytes);
    const rows: string[][] = [];
    wsDoc.querySelectorAll('sheetData > row').forEach((rowEl) => {
      const rowArr: string[] = [];
      rowEl.querySelectorAll('c').forEach((cellEl) => {
        const ref = cellEl.getAttribute('r');
        const colIdx = ref ? colRefToIndex(ref) : rowArr.length;
        const type = cellEl.getAttribute('t');
        let val = '';
        if (type === 'inlineStr') {
          val = Array.from(cellEl.querySelectorAll('t')).map((el) => el.textContent ?? '').join('');
        } else {
          const v = cellEl.querySelector('v')?.textContent ?? '';
          if (type === 's') val = sharedStrings[Number(v)] ?? v;
          else if (type === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
          else val = v;
        }
        rowArr[colIdx] = val;
      });
      if (rowArr.some((x) => x !== undefined && x !== '')) rows.push(rowArr);
    });
    sheets.push({ name, rows });
  });

  if (!sheets.length) throw new Error(t('t.xlsx.badFile'));
  return sheets;
}

export const excelViewer: Tool = {
  id: 'excel-viewer',
  name: 'Excel Viewer',
  description: 'Open .xlsx spreadsheets locally with sheet tabs, search, sorting, and CSV export.',
  category: 'Data',
  keywords: ['excel', 'xlsx', 'spreadsheet', 'workbook', 'sheet', 'viewer', 'csv', 'table'],
  icon: '📊',
  mount(root) {
    const viewer = createTableViewer('sheet.csv');
    const sheetBar = h('div', { class: 'chips', hidden: true });
    let sheets: SheetData[] = [];

    function selectSheet(idx: number) {
      const s = sheets[idx];
      if (!s) return;
      clear(sheetBar);
      sheetBar.hidden = sheets.length <= 1;
      sheets.forEach((sh, i) => {
        sheetBar.append(
          h('button', { class: `chip${i === idx ? ' on' : ''}`, type: 'button', onClick: () => selectSheet(i) }, sh.name),
        );
      });
      viewer.setRows(s.rows);
      viewer.setStatus(t('t.xlsx.loaded', { sheets: formatNumber(sheets.length), name: s.name }));
    }

    const drop = dropzone({
      accept: '.xlsx,.xlsm,.csv,.tsv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      multiple: false,
      title: t('t.xlsx.dropTitle'),
      hint: t('t.xlsx.dropHint'),
      onFiles: async (files) => {
        const f = files[0];
        try {
          if (/\.(csv|tsv)$/i.test(f.name)) {
            const text = await f.text();
            sheets = [{ name: f.name, rows: parseCsv(text, f.name.toLowerCase().endsWith('.tsv') ? '\t' : ',') }];
          } else {
            sheets = await parseXlsx(await f.arrayBuffer());
          }
          selectSheet(0);
        } catch (err) {
          viewer.setRows([]);
          viewer.setStatus((err as Error).message || t('t.xlsx.badFile'), true);
        }
      },
    });

    root.append(drop, sheetBar, viewer.element);
  },
};
