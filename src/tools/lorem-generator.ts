import type { Tool } from '../types';
import { h, copyText } from '../ui';
import { t as tr } from '../i18n';

const W = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'.split(' ');
const r = (n: number) => { const b = new Uint32Array(1); crypto.getRandomValues(b); return b[0] % n; };

export const loremGenerator: Tool = {
  id: 'lorem-generator', name: 'Lorem Ipsum', description: 'Generate placeholder paragraphs, sentences or words for mockups.', category: 'Text',
  keywords: ['lorem', 'ipsum', 'placeholder', 'dummy', 'text', 'filler', 'paragraph'], icon: '📄',
  mount(root) {
    let kind = 'p', n = 3, classic = true;
    const out = h('textarea', { class: 'code', style: 'min-height:30vh', readonly: true }), status = h('div', { class: 'status', role: 'status' });
    const sentence = () => { const w = Array.from({ length: 8 + r(10) }, () => W[r(W.length)]); w[0] = w[0][0].toUpperCase() + w[0].slice(1); return w.join(' ') + '.'; };
    const gen = () => {
      const para = () => Array.from({ length: 3 + r(4) }, sentence).join(' ');
      let t = kind === 'p' ? Array.from({ length: n }, para).join('\n\n') : kind === 's' ? Array.from({ length: n }, sentence).join(' ') : Array.from({ length: n }, () => W[r(W.length)]).join(' ');
      if (classic) t = t.replace(/^[^ ]+ [^ ]+/, 'Lorem ipsum'); out.value = t;
    };
    root.append(h('div', { class: 'panel controls' },
      h('label', {}, tr('t.lorem.type'), h('select', { onChange: (e: Event) => { kind = (e.target as HTMLSelectElement).value; gen(); } }, h('option', { value: 'p' }, tr('t.lorem.paras')), h('option', { value: 's' }, tr('t.lorem.sents')), h('option', { value: 'w' }, tr('t.lorem.words')))),
      h('label', {}, tr('t.lorem.amount'), h('input', { type: 'number', min: '1', max: '200', value: '3', onInput: (e: Event) => { n = Math.min(200, Math.max(1, Math.floor(Number((e.target as HTMLInputElement).value) || 1))); gen(); } })),
      h('label', { class: 'checks' }, h('span', {}, h('input', { type: 'checkbox', checked: true, onChange: (e: Event) => { classic = (e.target as HTMLInputElement).checked; gen(); } }), tr('t.lorem.classic')))),
      out, h('div', { class: 'row' }, h('button', { class: 'btn primary', onClick: () => void copyText(out.value, status) }, tr('c.copy')), h('button', { class: 'btn', onClick: gen }, tr('c.regenerate'))), status); gen();
  },
};
