import type { Tool } from '../types';
import { h, copyText } from '../ui';
import { t as tr, getLang } from '../i18n';

const OPS: [string, (l: string[]) => string[]][] = [
  ['t.line.sortAZ', (l) => [...l].sort((a, b) => a.localeCompare(b, getLang()))], ['t.line.sortZA', (l) => [...l].sort((a, b) => b.localeCompare(a, getLang()))], ['t.line.dedupe', (l) => [...new Set(l)]],
  ['t.line.reverse', (l) => [...l].reverse()], ['t.line.trim', (l) => l.map((x) => x.trim())], ['t.line.empty', (l) => l.filter((x) => x.trim())],
  ['t.line.shuffle', (l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const b = new Uint32Array(1); crypto.getRandomValues(b); const j = b[0] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }],
  ['t.line.number', (l) => l.map((x, i) => `${i + 1}. ${x}`)],
];

export const lineTools: Tool = {
  id: 'line-tools', name: 'Line Tools', description: 'Sort, dedupe, reverse, trim and shuffle lines of text.', category: 'Text',
  keywords: ['sort', 'duplicate', 'dedupe', 'lines', 'reverse', 'shuffle', 'list', 'unique', 'clean'], icon: '📋',
  mount(root) {
    const t = h('textarea', { class: 'code', style: 'min-height:28vh', placeholder: tr('t.line.ph'), onInput: count }), info = h('div', { class: 'muted' }), status = h('div', { class: 'status', role: 'status' });
    function count() { const n = t.value ? t.value.split('\n').length : 0; info.textContent = tr('t.line.count', { count: n }); }
    root.append(t, info, h('div', { class: 'toolbar', style: 'margin-top:.6rem' }, ...OPS.map(([n, fn]) => h('button', { class: 'btn small', onClick: () => { t.value = fn(t.value.split('\n')).join('\n'); count(); } }, tr(n)))),
      h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => void copyText(t.value, status) }, tr('c.copy')), h('button', { class: 'btn ghost', onClick: () => { t.value = ''; count(); } }, tr('c.clear'))), status); count();
  },
};
