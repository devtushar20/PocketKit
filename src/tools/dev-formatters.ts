import type { Tool } from '../types';
import { h, copyText, download } from '../ui';
import { t, formatNumber } from '../i18n';
import {
  formatHtmlOrXml,
  minifyMarkup,
  validateXml,
  formatCss,
  minifyCss,
  formatJs,
  minifyJs,
  encodeHtmlEntities,
  decodeHtmlEntities,
} from '../formatters';

function buildFormatterTool(opts: {
  id: string;
  name: string;
  description: string;
  keywords: string[];
  icon: string;
  sample: string;
  ext: string;
  formatFn: (s: string, indent: string) => string;
  minifyFn: (s: string) => string;
  validateFn?: (s: string) => { ok: boolean; error?: string };
}): Tool {
  return {
    id: opts.id,
    name: opts.name,
    description: opts.description,
    category: 'Developer',
    keywords: opts.keywords,
    icon: opts.icon,
    mount(root) {
      const inp = h('textarea', { class: 'code', style: 'min-height:22vh', spellcheck: 'false', placeholder: opts.sample });
      const out = h('textarea', { class: 'code', style: 'min-height:22vh', readonly: true, placeholder: t('c.result') });
      const indentSel = h('select', {},
        h('option', { value: '  ' }, t('t.devFmt.twoSpaces')),
        h('option', { value: '    ' }, t('t.devFmt.fourSpaces')),
        h('option', { value: '\t' }, t('t.devFmt.tab')),
      );
      const status = h('div', { class: 'status', role: 'status' });

      const run = (mode: 'format' | 'minify') => {
        const src = inp.value;
        if (!src.trim()) {
          out.value = '';
          status.className = 'status bad';
          status.textContent = t('t.devFmt.empty');
          return;
        }
        if (opts.validateFn) {
          const v = opts.validateFn(src);
          if (!v.ok) {
            status.className = 'status bad';
            status.textContent = v.error ?? t('c.failed');
            return;
          }
        }
        try {
          out.value = mode === 'format' ? opts.formatFn(src, indentSel.value) : opts.minifyFn(src);
          status.className = 'status ok';
          status.textContent = `${t('c.done')} · ${formatNumber(src.length)} → ${formatNumber(out.value.length)}`;
        } catch (err) {
          status.className = 'status bad';
          status.textContent = err instanceof Error ? err.message : t('c.failed');
        }
      };

      root.append(
        h('div', { class: 'row' },
          h('label', {}, t('t.devFmt.indent'), indentSel),
          h('span', { class: 'spacer' }),
          h('button', { class: 'btn small ghost', onClick: () => { inp.value = opts.sample; run('format'); } }, t('t.devFmt.sample')),
          h('button', { class: 'btn small ghost', onClick: () => { inp.value = ''; out.value = ''; status.textContent = ''; } }, t('c.clear')),
        ),
        inp,
        h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
          h('button', { class: 'btn primary', onClick: () => run('format') }, t('t.devFmt.beautify')),
          h('button', { class: 'btn', onClick: () => run('minify') }, t('t.devFmt.minify')),
          h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
          h('button', { class: 'btn ghost', onClick: () => out.value && download(new Blob([out.value], { type: 'text/plain' }), `formatted.${opts.ext}`) }, t('c.download')),
        ),
        out,
        status,
      );
    },
  };
}

export const htmlFormatter: Tool = buildFormatterTool({
  id: 'html-formatter',
  name: 'HTML Formatter',
  description: 'Beautify or minify HTML templates with indentation control and void-tag awareness.',
  keywords: ['html', 'formatter', 'beautify', 'minify', 'markup', 'pretty print'],
  icon: '🌐',
  ext: 'html',
  sample: '<div class="card"><h2>Hello</h2><p>PocketKit runs <strong>locally</strong>.</p><img src="a.png" alt="ok"></div>',
  formatFn: (s, ind) => formatHtmlOrXml(s, ind, false),
  minifyFn: minifyMarkup,
});

export const cssFormatter: Tool = buildFormatterTool({
  id: 'css-formatter',
  name: 'CSS Formatter',
  description: 'Format or compress CSS stylesheets and media queries cleanly in browser.',
  keywords: ['css', 'formatter', 'beautify', 'minify', 'stylesheet', 'compress'],
  icon: '🎭',
  ext: 'css',
  sample: '.card{display:flex;gap:12px;padding:16px;background:#fff}@media(max-width:600px){.card{flex-direction:column}}',
  formatFn: formatCss,
  minifyFn: minifyCss,
});

export const jsFormatter: Tool = buildFormatterTool({
  id: 'js-formatter',
  name: 'JavaScript Formatter',
  description: 'Beautify or minify JavaScript code while preserving strings, templates, and comments.',
  keywords: ['javascript', 'js', 'formatter', 'beautify', 'minify', 'code'],
  icon: '⚡',
  ext: 'js',
  sample: 'function greet(name){const msg=`Hello, ${name}!`;if(name){return msg.trim();}return "Hi";}',
  formatFn: formatJs,
  minifyFn: minifyJs,
});

export const xmlFormatter: Tool = buildFormatterTool({
  id: 'xml-formatter',
  name: 'XML Formatter',
  description: 'Validate well-formed XML/SVG, pretty-print nested tags, or minify to compact XML.',
  keywords: ['xml', 'formatter', 'validate', 'beautify', 'minify', 'svg', 'pretty'],
  icon: '📜',
  ext: 'xml',
  sample: '<?xml version="1.0"?><catalog><book id="101"><title>PocketKit</title><price>0</price></book></catalog>',
  formatFn: (s, ind) => formatHtmlOrXml(s, ind, true),
  minifyFn: minifyMarkup,
  validateFn: validateXml,
});

export const htmlEntities: Tool = {
  id: 'html-entities',
  name: 'HTML Entity Encoder / Decoder',
  description: 'Escape special characters to safe HTML entities or decode named/numeric HTML entities back to text.',
  category: 'Developer',
  keywords: ['html', 'entities', 'escape', 'unescape', 'xss', 'encode', 'decode'],
  icon: '🔤',
  mount(root) {
    const inp = h('textarea', { class: 'code', style: 'min-height:18vh', spellcheck: 'false', placeholder: t('t.htmlEnt.ph') });
    const out = h('textarea', { class: 'code', style: 'min-height:18vh', readonly: true, placeholder: t('c.result') });
    const nonAsciiIn = h('input', { type: 'checkbox' });
    const status = h('div', { class: 'status', role: 'status' });

    const run = (mode: 'enc' | 'dec') => {
      out.value = mode === 'enc' ? encodeHtmlEntities(inp.value, nonAsciiIn.checked) : decodeHtmlEntities(inp.value);
      status.className = 'status ok';
      status.textContent = t('c.done');
    };

    root.append(
      inp,
      h('div', { class: 'panel controls', style: 'margin-top:.6rem' },
        h('label', { class: 'checks' }, h('span', {}, nonAsciiIn, t('t.htmlEnt.nonAscii'))),
      ),
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: () => run('enc') }, t('t.base64.encode')),
        h('button', { class: 'btn', onClick: () => run('dec') }, t('t.base64.decode')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
        h('button', { class: 'btn ghost', onClick: () => { inp.value = ''; out.value = ''; status.textContent = ''; } }, t('c.clear')),
      ),
      out,
      status,
    );
  },
};
