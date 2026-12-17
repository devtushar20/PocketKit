import type { Tool } from '../types';
import { h, clear } from '../ui';
import { t as tr, getLang, formatNumber } from '../i18n';

const STOP = new Set('the a an and or but of to in on at for with is are was were be been it this that as by from not no so if you i we they he she his her our your my me do does did have has had will would can could'.split(' '));
const seg = (g: 'word' | 'grapheme') => (typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(getLang(), { granularity: g }) : null);

export const wordCounter: Tool = {
  id: 'word-counter', name: 'Word Counter', description: 'Count words, characters, sentences and reading time, with top keywords.', category: 'Text',
  keywords: ['word', 'count', 'characters', 'sentences', 'reading time', 'text', 'keywords', 'length'], icon: '📝',
  mount(root) {
    const grid = h('div', { class: 'stats' }), kw = h('div', { class: 'results' });
    const text = h('textarea', { class: 'code', style: 'min-height:30vh', placeholder: tr('t.wc.ph'), onInput: update });
    root.append(text, h('div', { class: 'row' }, h('button', { class: 'btn ghost', onClick: () => { text.value = ''; update(); } }, tr('c.clear'))), grid, h('h2', { style: 'margin-top:1rem' }, tr('t.wc.topKw')), kw);
    update();

    function update() {
      const t = text.value, ws = seg('word'), gs = seg('grapheme');
      const words = (ws ? Array.from(ws.segment(t)).filter((s) => s.isWordLike).map((s) => s.segment) : t.match(/[\p{L}\p{N}'’-]+/gu) ?? []);
      const chars = gs ? Array.from(gs.segment(t)).length : Array.from(t).length;
      const noSpace = gs ? Array.from(gs.segment(t.replace(/\s/g, ''))).length : Array.from(t.replace(/\s/g, '')).length;
      const sentences = (t.match(/[^.!?。！？]+[.!?。！？]+|[^.!?。！？\s][^.!?。！？]*$/g) ?? []).filter((s) => s.trim()).length;
      const paras = t.split(/\n\s*\n/).filter((p) => p.trim()).length, lines = t ? t.split('\n').length : 0;
      const mins = (n: number) => (words.length ? (words.length / n < 1 ? tr('t.wc.lt1m') : tr('t.wc.min', { n: Math.round(words.length / n) })) : tr('t.wc.min', { n: 0 }));
      const stats: [string, string][] = [[formatNumber(words.length), tr('t.wc.words')], [formatNumber(chars), tr('t.wc.chars')], [formatNumber(noSpace), tr('t.wc.noSpace')], [formatNumber(sentences), tr('t.wc.sents')], [formatNumber(paras), tr('t.wc.paras')], [formatNumber(lines), tr('t.wc.lines')], [mins(238), tr('t.wc.readTime')], [mins(150), tr('t.wc.speakTime')]];
      clear(grid); stats.forEach(([v, l]) => grid.append(h('div', { class: 'statbox' }, h('b', {}, v), h('span', {}, l))));
      const freq = new Map<string, number>();
      words.map((w) => w.toLowerCase().replace(/^['’-]+|['’-]+$/g, '')).filter((w) => w.length > 2 && !STOP.has(w)).forEach((w) => freq.set(w, (freq.get(w) ?? 0) + 1));
      const top = [...freq].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], getLang())).slice(0, 8);
      clear(kw);
      if (!top.length) kw.append(h('p', { class: 'muted' }, tr('t.wc.kwHint')));
      top.forEach(([w, n]) => kw.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, w), h('div', { class: 'item-meta' }, `${n}× · ${((n / words.length) * 100).toFixed(1)}%`))));
    }
  },
};
