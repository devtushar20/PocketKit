import type { Tool } from '../types';
import { h, clear } from '../ui';
import { t as tr } from '../i18n';

export const textDiff: Tool = {
  id: 'text-diff', name: 'Text Diff', description: 'Compare two texts line by line and see what was added or removed.', category: 'Text',
  keywords: ['diff', 'compare', 'difference', 'changes', 'merge', 'text'], icon: '↔️',
  mount(root) {
    const a = h('textarea', { class: 'code', style: 'min-height:16vh', placeholder: tr('t.diff.orig'), onInput: run }), b = h('textarea', { class: 'code', style: 'min-height:16vh', placeholder: tr('t.diff.changed'), onInput: run });
    const out = h('div', { class: 'out', style: 'white-space:pre-wrap' }), status = h('div', { class: 'status' });
    root.append(a, h('div', { style: 'height:.6rem' }), b, status, out); 
    function run() {
      const x = a.value.split('\n'), y = b.value.split('\n'); clear(out);
      if (x.length * y.length > 4e6) { status.className = 'status bad'; status.textContent = tr('t.diff.tooLarge'); return; }
      const L = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
      for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      let i = 0, j = 0, add = 0, del = 0;
      const line = (cls: string, p: string, s: string) => out.append(h('div', { class: cls }, `${p} ${s}`));
      while (i < x.length || j < y.length) {
        if (i < x.length && j < y.length && x[i] === y[j]) { line('dl', ' ', x[i]); i++; j++; }
        else if (j < y.length && (i === x.length || L[i][j + 1] >= L[i + 1][j])) { line('dl add', '+', y[j++]); add++; }
        else { line('dl del', '−', x[i++]); del++; }
      }
      status.className = 'status'; status.textContent = add || del ? tr('t.diff.stats', { add, del }) : tr('t.diff.same');
    }
  },
};
