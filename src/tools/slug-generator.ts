import type { Tool } from '../types';
import { h, copyText } from '../ui';
import { t as tr } from '../i18n';

export const slugGenerator: Tool = {
  id: 'slug-generator', name: 'Slug Generator', description: 'Turn titles into clean URL slugs, one per line.', category: 'Text',
  keywords: ['slug', 'url', 'permalink', 'seo', 'kebab', 'title', 'clean', 'link'], icon: '🧷',
  mount(root) {
    let sep = '-', max = 0;
    const inp = h('textarea', { class: 'code', style: 'min-height:16vh', placeholder: tr('t.slug.ph'), onInput: u }), out = h('textarea', { class: 'code', style: 'min-height:16vh', readonly: true }), status = h('div', { class: 'status', role: 'status' });
    root.append(inp, h('div', { class: 'panel controls' }, h('label', {}, tr('t.slug.sep'), h('select', { onChange: (e: Event) => { sep = (e.target as HTMLSelectElement).value; u(); } }, h('option', { value: '-' }, tr('t.slug.hyphen')), h('option', { value: '_' }, tr('t.slug.under')))),
      h('label', {}, tr('t.slug.maxLen'), h('input', { type: 'number', min: '0', value: '0', onInput: (e: Event) => { max = Math.max(0, Math.floor(Number((e.target as HTMLInputElement).value) || 0)); u(); } }))), out, h('div', { class: 'row' }, h('button', { class: 'btn primary', onClick: () => void copyText(out.value, status) }, tr('c.copy'))), status);
    function u() { out.value = inp.value.split('\n').map((t) => { let s = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, sep).replace(new RegExp(`^\\${sep}+|\\${sep}+$`, 'g'), ''); if (max) s = s.slice(0, max).replace(new RegExp(`\\${sep}+$`), ''); return s; }).join('\n'); }
  },
};
