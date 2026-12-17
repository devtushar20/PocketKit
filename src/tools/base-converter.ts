import type { Tool } from '../types';
import { h } from '../ui';
import { t } from '../i18n';

const BASES: [string, number, RegExp][] = [['t.baseConv.b2', 2, /^[01]+$/], ['t.baseConv.b8', 8, /^[0-7]+$/], ['t.baseConv.b10', 10, /^\d+$/], ['t.baseConv.b16', 16, /^[0-9a-f]+$/i]];

export const baseConverter: Tool = {
  id: 'base-converter', name: 'Number Base Converter', description: 'Convert between binary, octal, decimal and hexadecimal.', category: 'Developer',
  keywords: ['binary', 'hex', 'octal', 'decimal', 'base', 'convert', 'number', 'bits'], icon: '🔢',
  mount(root) {
    const status = h('div', { class: 'status', role: 'status' }), ins = BASES.map(([, b, re]) => h('input', { class: 'field', spellcheck: 'false', autocapitalize: 'off', onInput: (e: Event) => from(e.target as HTMLInputElement, b, re) }) as HTMLInputElement);
    root.append(h('p', { class: 'muted' }, t('t.baseConv.hint')), ...BASES.map(([l], i) => h('label', { style: 'margin-bottom:.6rem' }, t(l), ins[i])), status);
    function from(src: HTMLInputElement, base: number, re: RegExp) {
      const v = src.value.trim().replace(/^0[bxo]/i, '').replace(/[\s_]/g, '');
      if (!v) { ins.forEach((i) => (i.value = '')); status.textContent = ''; return; }
      if (!re.test(v)) { status.className = 'status bad'; status.textContent = t('t.baseConv.invalid', { base }); return; }
      const n = BigInt(base === 10 ? v : base === 16 ? `0x${v}` : base === 8 ? `0o${v}` : `0b${v}`); status.className = 'status'; status.textContent = '';
      ins.forEach((i, k) => { if (i !== src) i.value = n.toString(BASES[k][1]).toUpperCase(); });
    }
  },
};
