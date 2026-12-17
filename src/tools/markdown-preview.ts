import type { Tool } from '../types';
import { h, copyText } from '../ui';
import { t } from '../i18n';

const SAFE = /^(https?:|mailto:)/i;
function inline(s: string, into: Node) {
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*|__[^_]+__)|(\*[^*\s][^*]*\*|_[^_\s][^_]*_)|(~~[^~]+~~)|(\[[^\]]+\]\([^)\s]+\))/g; let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    into.appendChild(document.createTextNode(s.slice(last, m.index))); const t = m[0], el = (tag: string, inner: string) => { const e = document.createElement(tag); inline(inner, e); into.appendChild(e); };
    if (m[1]) { const c = document.createElement('code'); c.textContent = t.slice(1, -1); into.appendChild(c); } else if (m[2]) el('strong', t.slice(2, -2)); else if (m[3]) el('em', t.slice(1, -1)); else if (m[4]) el('del', t.slice(2, -2));
    else { const mm = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(t)!; const a = document.createElement('a'); inline(mm[1], a); if (SAFE.test(mm[2])) { a.href = mm[2]; a.target = '_blank'; a.rel = 'noopener noreferrer'; } into.appendChild(a); }
    last = m.index + t.length;
  }
  into.appendChild(document.createTextNode(s.slice(last)));
}
export function render(md: string, out: HTMLElement) {
  out.replaceChildren(); const lines = md.replace(/\r/g, '').split('\n'); let i = 0;
  const add = (tag: string, text: string) => { const e = document.createElement(tag); inline(text, e); out.appendChild(e); };
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) { const buf: string[] = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; const pre = document.createElement('pre'), c = document.createElement('code'); c.textContent = buf.join('\n'); pre.appendChild(c); out.appendChild(pre); continue; }
    const hd = /^(#{1,6})\s+(.*)$/.exec(l); if (hd) { add(`h${hd[1].length}`, hd[2]); i++; continue; }
    if (/^(-{3,}|\*{3,})\s*$/.test(l)) { out.appendChild(document.createElement('hr')); i++; continue; }
    if (/^>\s?/.test(l)) { const buf: string[] = []; while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, '')); add('blockquote', buf.join(' ')); continue; }
    const li = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(l);
    if (li) { const ol = /\d/.test(li[2]), list = document.createElement(ol ? 'ol' : 'ul'); while (i < lines.length) { const x = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(lines[i]); if (!x || /\d/.test(x[2]) !== ol) break; const item = document.createElement('li'); inline(x[3], item); list.appendChild(item); i++; } out.appendChild(list); continue; }
    if (!l.trim()) { i++; continue; }
    const buf: string[] = []; while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>|\s*([-*+]|\d+\.)\s)/.test(lines[i])) buf.push(lines[i++]); add('p', buf.join(' '));
  }
}

export const markdownPreview: Tool = {
  id: 'markdown-preview', name: 'Markdown Preview', description: 'Write Markdown and see a live preview. Copy the result as HTML.', category: 'Text',
  keywords: ['markdown', 'md', 'preview', 'readme', 'html', 'editor', 'format', 'write'], icon: '📖',
  mount(root) {
    const src = h('textarea', { class: 'code', style: 'min-height:26vh', spellcheck: 'false', onInput: () => render(src.value, view) }, t('t.md.sample'));
    const view = h('div', { class: 'md out', style: 'white-space:normal' }), status = h('div', { class: 'status', role: 'status' });
    root.append(src, h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => void copyText(view.innerHTML, status) }, t('t.md.copyHtml')), h('button', { class: 'btn ghost', onClick: () => void copyText(src.value, status) }, t('t.md.copyMd'))), status, h('h2', { style: 'margin-top:1rem' }, t('t.md.preview')), view);
    render(src.value, view);
  },
};
