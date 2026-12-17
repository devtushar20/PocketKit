import type { Tool } from '../types';
import { h, clear, dropzone, copyText, download, baseName } from '../ui';
import { makeZip } from '../zip';
import { parseCsv, csvCell } from './json-csv';
import { parseXlsx, type SheetData } from './excel-viewer';
import { jsonToXml, xmlToJson, jsonToYaml, yamlToJson, buildXlsxBlob, sqlToCsv } from '../data-engines';
import { t, formatNumber } from '../i18n';

function textConverterTool(opts: {
  id: string;
  name: string;
  description: string;
  keywords: string[];
  icon: string;
  sample: string;
  outExt: string;
  outMime: string;
  convertBtn: () => string;
  fn: (s: string) => string;
}): Tool {
  return {
    id: opts.id,
    name: opts.name,
    description: opts.description,
    category: 'Data',
    keywords: opts.keywords,
    icon: opts.icon,
    mount(root) {
      const inp = h('textarea', { class: 'code', style: 'min-height:20vh', spellcheck: 'false', placeholder: opts.sample });
      const out = h('textarea', { class: 'code', style: 'min-height:20vh', readonly: true, placeholder: t('c.result') });
      const status = h('div', { class: 'status', role: 'status' });
      const run = () => {
        try {
          out.value = opts.fn(inp.value);
          status.className = 'status ok';
          status.textContent = t('c.done');
        } catch (err) {
          out.value = '';
          status.className = 'status bad';
          status.textContent = err instanceof Error ? err.message : t('c.failed');
        }
      };
      root.append(
        h('div', { class: 'row' },
          h('button', { class: 'btn small ghost', onClick: () => { inp.value = opts.sample; run(); } }, t('t.devFmt.sample')),
          h('span', { class: 'spacer' }),
          h('button', { class: 'btn small ghost', onClick: () => { inp.value = ''; out.value = ''; status.textContent = ''; } }, t('c.clear')),
        ),
        inp,
        h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
          h('button', { class: 'btn primary', onClick: run }, opts.convertBtn()),
          h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
          h('button', { class: 'btn ghost', onClick: () => out.value && download(new Blob([out.value], { type: opts.outMime }), `converted.${opts.outExt}`) }, t('c.download')),
        ),
        out,
        status,
      );
    },
  };
}

export const jsonToXmlTool: Tool = textConverterTool({
  id: 'json-to-xml',
  name: 'JSON to XML',
  description: 'Convert JSON objects and arrays into clean, well-formed UTF-8 XML.',
  keywords: ['json', 'xml', 'convert', 'serialize', 'data'],
  icon: '🔀',
  sample: '{"users":[{"id":1,"name":"Ada"},{"id":2,"name":"Grace"}]}',
  outExt: 'xml',
  outMime: 'application/xml',
  convertBtn: () => t('t.data.convert'),
  fn: (s) => jsonToXml(JSON.parse(s)),
});

export const xmlToJsonTool: Tool = textConverterTool({
  id: 'xml-to-json',
  name: 'XML to JSON',
  description: 'Parse XML elements and attributes into structured, formatted JSON.',
  keywords: ['xml', 'json', 'convert', 'parse', 'data'],
  icon: '📋',
  sample: '<users><user id="1"><name>Ada</name><active>true</active></user></users>',
  outExt: 'json',
  outMime: 'application/json',
  convertBtn: () => t('t.data.convert'),
  fn: (s) => JSON.stringify(xmlToJson(s), null, 2),
});

export const jsonToYamlTool: Tool = textConverterTool({
  id: 'json-to-yaml',
  name: 'JSON to YAML',
  description: 'Convert JSON payloads into clean, readable YAML for configuration files.',
  keywords: ['json', 'yaml', 'yml', 'config', 'convert'],
  icon: '📄',
  sample: '{"name":"PocketKit","port":8080,"features":["local","private"]}',
  outExt: 'yaml',
  outMime: 'text/yaml',
  convertBtn: () => t('t.data.convert'),
  fn: (s) => jsonToYaml(JSON.parse(s)),
});

export const yamlToJsonTool: Tool = textConverterTool({
  id: 'yaml-to-json',
  name: 'YAML to JSON',
  description: 'Parse YAML mappings, lists, and scalars into validated JSON.',
  keywords: ['yaml', 'yml', 'json', 'convert', 'parse', 'config'],
  icon: '📐',
  sample: 'name: PocketKit\nport: 8080\nfeatures:\n  - local\n  - private',
  outExt: 'json',
  outMime: 'application/json',
  convertBtn: () => t('t.data.convert'),
  fn: (s) => JSON.stringify(yamlToJson(s), null, 2),
});

export const excelToCsv: Tool = {
  id: 'excel-to-csv',
  name: 'Excel to CSV',
  description: 'Extract sheets from .xlsx workbooks and download individual or zipped RFC-4180 CSV files.',
  category: 'Data',
  keywords: ['excel', 'xlsx', 'csv', 'export', 'spreadsheet', 'convert'],
  icon: '📊',
  mount(root) {
    let sheets: SheetData[] = [];
    let fileBase = 'workbook';
    const sheetSel = h('select', { onChange: paintPreview });
    const out = h('textarea', { class: 'code', style: 'min-height:22vh', readonly: true, placeholder: t('c.result') });
    const dlBtn = h('button', { class: 'btn primary', disabled: true, onClick: downloadSheet }, t('c.download'));
    const zipBtn = h('button', { class: 'btn', disabled: true, onClick: downloadZip }, t('c.downloadAllZip'));
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      dropzone({
        accept: '.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        multiple: false,
        title: t('t.xlsxCsv.dropTitle'),
        onFiles: (files) => void loadFile(files[0]),
      }),
      h('div', { class: 'panel row' },
        h('label', {}, t('t.xlsx.sheet'), sheetSel),
        h('span', { class: 'spacer' }),
        dlBtn,
        zipBtn,
      ),
      out,
      status,
    );

    async function loadFile(f: File) {
      status.className = 'status';
      status.textContent = t('c.reading');
      try {
        sheets = await parseXlsx(await f.arrayBuffer());
        fileBase = baseName(f.name);
        clear(sheetSel);
        sheets.forEach((sh, i) => sheetSel.append(h('option', { value: String(i) }, `${sh.name} (${formatNumber(sh.rows.length)})`)));
        dlBtn.disabled = false;
        zipBtn.disabled = sheets.length < 2;
        paintPreview();
        status.className = 'status ok';
        status.textContent = `${f.name} · ${formatNumber(sheets.length)}`;
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('t.xlsx.badFile');
      }
    }

    function sheetCsv(sh: SheetData): string {
      return sh.rows.map((r) => r.map(csvCell).join(',')).join('\n');
    }

    function paintPreview() {
      const sh = sheets[Number(sheetSel.value)];
      out.value = sh ? sheetCsv(sh) : '';
    }

    function downloadSheet() {
      const sh = sheets[Number(sheetSel.value)];
      if (!sh) return;
      download(new Blob([sheetCsv(sh)], { type: 'text/csv;charset=utf-8' }), `${fileBase}-${sh.name}.csv`);
    }

    function downloadZip() {
      if (!sheets.length) return;
      const enc = new TextEncoder();
      const blob = makeZip(sheets.map((sh) => ({ name: `${sh.name}.csv`, data: enc.encode(sheetCsv(sh)) })));
      download(blob, `${fileBase}-csv.zip`);
    }
  },
};

export const csvToExcel: Tool = {
  id: 'csv-to-excel',
  name: 'CSV to Excel',
  description: 'Convert pasted or dropped CSV files into real downloadable .xlsx Excel spreadsheets locally.',
  category: 'Data',
  keywords: ['csv', 'excel', 'xlsx', 'spreadsheet', 'export', 'convert'],
  icon: '📈',
  mount(root) {
    const inp = h('textarea', {
      class: 'code',
      style: 'min-height:22vh',
      spellcheck: 'false',
      placeholder: 'name,role,score\nAda,Engineer,98\nGrace,Architect,99',
    });
    const sheetIn = h('input', { type: 'text', class: 'field', value: 'Sheet1' });
    const sepSel = h('select', {},
      h('option', { value: ',' }, t('t.csv.comma')),
      h('option', { value: ';' }, t('t.csv.semicolon')),
      h('option', { value: '\t' }, t('t.csv.tab')),
    );
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      dropzone({
        accept: '.csv,.tsv,text/csv',
        multiple: false,
        title: t('t.csvXlsx.dropTitle'),
        onFiles: (files) => void files[0].text().then((txt) => { inp.value = txt; status.textContent = files[0].name; }),
      }),
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.xlsx.sheet'), sheetIn),
        h('label', {}, t('t.csv.delimiter'), sepSel),
      ),
      inp,
      h('div', { class: 'row', style: 'margin-top:.6rem' },
        h('button', { class: 'btn primary', onClick: exportXlsx }, t('t.csvXlsx.export')),
        h('button', { class: 'btn ghost', onClick: () => { inp.value = ''; status.textContent = ''; } }, t('c.clear')),
      ),
      status,
    );

    function exportXlsx() {
      const rows = parseCsv(inp.value, sepSel.value);
      if (!rows.length) {
        status.className = 'status bad';
        status.textContent = t('t.csvXlsx.empty');
        return;
      }
      const blob = buildXlsxBlob(rows, sheetIn.value || 'Sheet1');
      status.className = 'status ok';
      status.textContent = `${t('c.done')} · ${formatNumber(rows.length)}`;
      download(blob, `${(sheetIn.value || 'data').replace(/[^A-Za-z0-9_-]+/g, '_')}.xlsx`);
    }
  },
};

export const sqlToCsvTool: Tool = textConverterTool({
  id: 'sql-to-csv',
  name: 'SQL to CSV',
  description: 'Extract rows from SQL INSERT statements or query result tables into downloadable CSV.',
  keywords: ['sql', 'csv', 'insert', 'table', 'database', 'export'],
  icon: '🗄️',
  sample: "INSERT INTO users (id, name, plan) VALUES\n(1, 'Ada', 'pro'),\n(2, 'Linus', 'free');",
  outExt: 'csv',
  outMime: 'text/csv',
  convertBtn: () => t('t.data.convert'),
  fn: (s) => sqlToCsv(s).csv,
});
