import type { Tool } from '../types';
import { h, copyText, download } from '../ui';
import { render } from './markdown-preview';
import { t, formatNumber } from '../i18n';

export const markdownEditor: Tool = {
  id: 'markdown-editor',
  name: 'Markdown Editor',
  description: 'Write and format Markdown with toolbar shortcuts, split preview, and .md/.html export.',
  category: 'Text',
  keywords: ['markdown', 'editor', 'md', 'write', 'readme', 'split', 'export', 'html', 'toolbar'],
  icon: '✍️',
  mount(root) {
    const src = h('textarea', { class: 'code', style: 'min-height:42vh', spellcheck: 'true', onInput: update }, t('t.mde.sample'));
    const view = h('div', { class: 'md out', style: 'white-space:normal;min-height:42vh;margin:0' });
    const split = h('div', { class: 'md-split is-split' }, src, view);
    const meta = h('span', { class: 'muted', style: 'font-size:.85rem;margin-inline-start:auto' });
    const status = h('div', { class: 'status', role: 'status' });
    const fileInp = h('input', { type: 'file', accept: '.md,.markdown,.txt', class: 'sr-only', tabindex: '-1' });

    fileInp.addEventListener('change', async () => {
      const f = fileInp.files?.[0];
      fileInp.value = '';
      if (!f) return;
      src.value = await f.text();
      update();
    });

    function wrap(before: string, after = before, placeholder = 'text') {
      const s = src.selectionStart;
      const e = src.selectionEnd;
      const sel = src.value.slice(s, e) || placeholder;
      src.setRangeText(`${before}${sel}${after}`, s, e, 'select');
      src.focus();
      update();
    }

    function prefixLine(prefix: string) {
      const s = src.selectionStart;
      const lineStart = src.value.lastIndexOf('\n', s - 1) + 1;
      src.setRangeText(prefix, lineStart, lineStart, 'end');
      src.focus();
      update();
    }

    function setMode(next: 'split' | 'edit' | 'preview') {
      src.hidden = next === 'preview';
      view.hidden = next === 'edit';
      split.classList.toggle('is-split', next === 'split');
      modeBtns.forEach(([m, b]) => b.classList.toggle('on', m === next));
    }

    const modeBtns: ['split' | 'edit' | 'preview', HTMLButtonElement][] = [
      ['split', h('button', { class: 'chip on', type: 'button', onClick: () => setMode('split') }, t('t.mde.split'))],
      ['edit', h('button', { class: 'chip', type: 'button', onClick: () => setMode('edit') }, t('t.mde.edit'))],
      ['preview', h('button', { class: 'chip', type: 'button', onClick: () => setMode('preview') }, t('t.md.preview'))],
    ];

    function update() {
      render(src.value, view);
      const words = src.value.trim() ? src.value.trim().split(/\s+/).length : 0;
      meta.textContent = t('t.mde.stats', { words: formatNumber(words), chars: formatNumber(src.value.length) });
    }

    const fmtBar = h(
      'div',
      { class: 'toolbar' },
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => prefixLine('# ') }, 'H1'),
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => prefixLine('## ') }, 'H2'),
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => wrap('**', '**', 'bold') }, 'B'),
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => wrap('*', '*', 'italic') }, 'I'),
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => wrap('`', '`', 'code') }, '</>'),
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => wrap('[', '](https://example.com)', 'link') }, t('t.mde.link')),
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => prefixLine('> ') }, t('t.mde.quote')),
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => prefixLine('- ') }, t('t.mde.list')),
      h('button', { class: 'btn small ghost', type: 'button', onClick: () => fileInp.click() }, t('t.mde.openFile')),
      meta,
      fileInp,
    );

    const viewBar = h('div', { class: 'seg', style: 'margin-top:.6rem' }, ...modeBtns.map(([, b]) => b));

    root.append(
      fmtBar,
      viewBar,
      split,
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onClick: () => download(new Blob([src.value], { type: 'text/markdown' }), 'document.md') }, t('t.mde.dlMd')),
        h('button', { class: 'btn', type: 'button', onClick: () => download(new Blob([view.innerHTML], { type: 'text/html' }), 'document.html') }, t('t.mde.dlHtml')),
        h('button', { class: 'btn secondary', type: 'button', onClick: () => void copyText(src.value, status) }, t('t.md.copyMd')),
        h('button', { class: 'btn ghost', type: 'button', onClick: () => void copyText(view.innerHTML, status) }, t('t.md.copyHtml')),
      ),
      status,
    );
    update();
  },
};
