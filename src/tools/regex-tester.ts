import type { Tool } from '../types';
import { h, clear } from '../ui';
import { t } from '../i18n';

const FLAGS: [string, string][] = [['g', 't.re.g'], ['i', 't.re.i'], ['m', 't.re.m'], ['s', 't.re.s'], ['u', 't.re.u']];
const MAX = 500;

export const regexTester: Tool = {
  id: 'regex-tester', name: 'Regex Tester', description: 'Test JavaScript regular expressions with live highlighting and groups.', category: 'Developer',
  keywords: ['regex', 'regexp', 'regular expression', 'match', 'replace', 'pattern', 'test'], icon: '🔍',
  mount(root) {
    const flags = new Set(['g']);
    const pattern = h('input', { class: 'field', placeholder: t('t.re.patPh'), spellcheck: 'false', autocapitalize: 'off', onInput: update, style: 'font-family:ui-monospace,Menlo,monospace' });
    const text = h('textarea', { class: 'code', style: 'min-height:22vh', placeholder: t('t.re.textPh'), spellcheck: 'false', onInput: update });
    const repl = h('input', { class: 'field', placeholder: t('t.re.replPh'), spellcheck: 'false', onInput: update });
    const status = h('div', { class: 'status', role: 'status' }), view = h('div', { class: 'out' }), list = h('div', { class: 'results' }), replOut = h('div', { class: 'out', hidden: true });
    root.append(pattern,
      h('div', { class: 'checks', style: 'margin:.6rem 0' }, ...FLAGS.map(([f, name]) => h('label', {}, h('input', { type: 'checkbox', checked: f === 'g', onChange: (e: Event) => { if ((e.target as HTMLInputElement).checked) flags.add(f); else flags.delete(f); update(); } }), ` ${f} · ${t(name)}`))),
      text, status, view, h('div', { class: 'panel' }, h('h2', {}, t('t.re.replace')), repl, replOut), list);

    function update() {
      clear(view); clear(list); replOut.hidden = true;
      if (!pattern.value) { status.className = 'status'; status.textContent = ''; view.append(text.value); return; }
      let re: RegExp;
      try { re = new RegExp(pattern.value, [...flags].join('')); } catch (e) { status.className = 'status bad'; status.textContent = e instanceof Error ? e.message : t('t.re.invalid'); view.append(text.value); return; }
      const src = text.value;
      const ms: RegExpMatchArray[] = [];
      if (re.global) { for (const m of src.matchAll(re)) { ms.push(m); if (ms.length >= MAX) break; } } else { const m = re.exec(src); if (m) ms.push(m); }
      let last = 0;
      for (const m of ms) {
        const at = m.index ?? 0;
        view.append(src.slice(last, at)); if (m[0]) view.append(h('mark', {}, m[0])); last = at + m[0].length;
      }
      view.append(src.slice(last));
      status.className = ms.length ? 'status ok' : 'status';
      status.textContent = ms.length ? t('t.re.match', { count: ms.length, plus: ms.length >= MAX ? '+' : '' }) : t('t.re.none');
      ms.slice(0, 50).forEach((m, i) => {
        const groups = m.slice(1).map((g, k) => `$${k + 1}: ${g === undefined ? '—' : JSON.stringify(g)}`);
        const named = Object.entries(m.groups ?? {}).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
        list.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, `#${i + 1} “${m[0]}”`), h('div', { class: 'item-meta' }, t('t.re.at', { index: m.index ?? 0 })),
          groups.length || named.length ? h('div', { class: 'item-meta', style: 'flex-basis:100%' }, [...groups, ...named].join('  ·  ')) : null));
      });
      if (repl.value) { replOut.hidden = false; replOut.textContent = src.replace(re, repl.value); }
    }
    update();
  },
};
