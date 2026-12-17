import type { Tool } from '../types';
import { h, copyText } from '../ui';
import { t } from '../i18n';

export const uuidGenerator: Tool = {
  id: 'uuid-generator', name: 'UUID Generator', description: 'Generate random version 4 UUIDs, one or many.', category: 'Developer',
  keywords: ['uuid', 'guid', 'id', 'random', 'unique', 'identifier', 'v4'], icon: '🆔',
  mount(root) {
    let n = 5, upper = false, nodash = false;
    const out = h('textarea', { class: 'code', style: 'min-height:26vh', readonly: true }), status = h('div', { class: 'status', role: 'status' });
    const gen = () => { out.value = Array.from({ length: n }, () => { let u: string = crypto.randomUUID(); if (nodash) u = u.replace(/-/g, ''); return upper ? u.toUpperCase() : u; }).join('\n'); };
    const chk = (label: string, set: (v: boolean) => void) => h('label', {}, h('input', { type: 'checkbox', onChange: (e: Event) => { set((e.target as HTMLInputElement).checked); gen(); } }), ` ${label}`);
    root.append(h('div', { class: 'panel controls' }, h('label', {}, t('t.uuid.howMany'), h('input', { type: 'number', min: '1', max: '500', value: '5', onInput: (e: Event) => { n = Math.min(500, Math.max(1, Math.floor(Number((e.target as HTMLInputElement).value) || 1))); gen(); } })),
      h('div', { class: 'checks' }, chk(t('t.uuid.upper'), (v) => (upper = v)), chk(t('t.uuid.noDash'), (v) => (nodash = v)))),
      out, h('div', { class: 'row' }, h('button', { class: 'btn primary', onClick: () => void copyText(out.value, status) }, t('c.copyAll')), h('button', { class: 'btn', onClick: gen }, t('c.regenerate'))), status);
    gen();
  },
};
