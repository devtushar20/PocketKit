import type { Tool } from '../types';
import { h, copyText } from '../ui';
import { t as tr } from '../i18n';

const words = (s: string) => s.replace(/([a-z\d])([A-Z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const MODES: [string, (s: string) => string][] = [
  ['t.case.upper', (s) => s.toUpperCase()], ['t.case.lower', (s) => s.toLowerCase()], ['t.case.title', (s) => s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, a, b) => a + b.toUpperCase())],
  ['t.case.sentence', (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_, a, b) => a + b.toUpperCase())],
  ['camelCase', (s) => words(s).map((w, i) => (i ? cap(w) : w.toLowerCase())).join('')], ['PascalCase', (s) => words(s).map(cap).join('')],
  ['snake_case', (s) => words(s).join('_').toLowerCase()], ['kebab-case', (s) => words(s).join('-').toLowerCase()], ['CONSTANT_CASE', (s) => words(s).join('_').toUpperCase()],
];

export const caseConverter: Tool = {
  id: 'case-converter', name: 'Case Converter', description: 'Switch text between upper, lower, title, camelCase, snake_case and more.', category: 'Text',
  keywords: ['case', 'upper', 'lower', 'title', 'camel', 'snake', 'kebab', 'capitalize'], icon: '🔠',
  mount(root) {
    const t = h('textarea', { class: 'code', style: 'min-height:24vh', placeholder: tr('t.case.ph') }), status = h('div', { class: 'status', role: 'status' });
    root.append(t, h('div', { class: 'toolbar', style: 'margin-top:.6rem' }, ...MODES.map(([n, fn]) => h('button', { class: 'btn small', onClick: () => { t.value = fn(t.value); } }, n.startsWith('t.case.') ? tr(n) : n))),
      h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => void copyText(t.value, status) }, tr('c.copy')), h('button', { class: 'btn ghost', onClick: () => { t.value = ''; } }, tr('c.clear'))), status);
  },
};
