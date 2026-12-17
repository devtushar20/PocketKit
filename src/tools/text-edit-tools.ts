import type { Tool } from '../types';
import { h, copyText, download } from '../ui';
import { t, formatNumber } from '../i18n';

export const findReplace: Tool = {
  id: 'find-replace',
  name: 'Find & Replace',
  description: 'Search and replace text cleanly with plain, whole-word, case-sensitive, or regex matching.',
  category: 'Text',
  keywords: ['find', 'replace', 'search', 'regex', 'substitute', 'text'],
  icon: '🔎',
  mount(root) {
    const findIn = h('input', { type: 'text', class: 'field', placeholder: t('t.findRep.findPh'), onInput: run });
    const repIn = h('input', { type: 'text', class: 'field', placeholder: t('t.findRep.repPh'), onInput: run });
    const caseIn = h('input', { type: 'checkbox', onChange: run });
    const wordIn = h('input', { type: 'checkbox', onChange: run });
    const regexIn = h('input', { type: 'checkbox', onChange: run });
    const inp = h('textarea', { class: 'code', style: 'min-height:18vh', placeholder: t('t.findRep.textPh'), onInput: run });
    const out = h('textarea', { class: 'code', style: 'min-height:18vh', readonly: true, placeholder: t('c.result') });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.findRep.find'), findIn),
        h('label', {}, t('t.findRep.replaceWith'), repIn),
        h('label', { class: 'checks' }, h('span', {}, caseIn, t('t.findRep.case'))),
        h('label', { class: 'checks' }, h('span', {}, wordIn, t('t.findRep.wholeWord'))),
        h('label', { class: 'checks' }, h('span', {}, regexIn, 'Regex')),
      ),
      inp,
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: run }, t('t.findRep.apply')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
        h('button', { class: 'btn ghost', onClick: () => out.value && download(new Blob([out.value], { type: 'text/plain' }), 'replaced.txt') }, t('c.download')),
        h('button', { class: 'btn ghost', onClick: () => { inp.value = ''; out.value = ''; findIn.value = ''; repIn.value = ''; status.textContent = ''; } }, t('c.clear')),
      ),
      out,
      status,
    );

    function run() {
      const text = inp.value;
      const needle = findIn.value;
      if (!needle) {
        out.value = text;
        status.className = 'status';
        status.textContent = '';
        return;
      }
      try {
        let pattern = regexIn.checked ? needle : needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (wordIn.checked) pattern = `\\b(?:${pattern})\\b`;
        const flags = caseIn.checked ? 'g' : 'gi';
        const re = new RegExp(pattern, flags);
        const matches = text.match(re)?.length ?? 0;
        const rep = regexIn.checked ? repIn.value : repIn.value.replace(/\$/g, '$$$$');
        out.value = text.replace(re, rep);
        status.className = 'status ok';
        status.textContent = t('t.findRep.count', { count: matches });
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      }
    }
  },
};

export const textCleaner: Tool = {
  id: 'text-cleaner',
  name: 'Text Cleaner',
  description: 'Strip HTML, collapse extra whitespace, remove emojis, accents, or blank lines in one click.',
  category: 'Text',
  keywords: ['clean', 'trim', 'strip html', 'whitespace', 'accents', 'normalize', 'text'],
  icon: '🧼',
  mount(root) {
    const inp = h('textarea', { class: 'code', style: 'min-height:18vh', placeholder: t('t.txtClean.ph') });
    const out = h('textarea', { class: 'code', style: 'min-height:18vh', readonly: true, placeholder: t('c.result') });
    const status = h('div', { class: 'status', role: 'status' });

    const opts = {
      trimLines: h('input', { type: 'checkbox', checked: true }),
      collapseSpaces: h('input', { type: 'checkbox', checked: true }),
      removeEmptyLines: h('input', { type: 'checkbox', checked: true }),
      stripHtml: h('input', { type: 'checkbox', checked: true }),
      smartQuotes: h('input', { type: 'checkbox', checked: true }),
      stripAccents: h('input', { type: 'checkbox' }),
      stripEmoji: h('input', { type: 'checkbox' }),
    };

    root.append(
      h('div', { class: 'panel controls' },
        h('label', { class: 'checks' }, h('span', {}, opts.trimLines, t('t.txtClean.trimLines'))),
        h('label', { class: 'checks' }, h('span', {}, opts.collapseSpaces, t('t.txtClean.collapseSpaces'))),
        h('label', { class: 'checks' }, h('span', {}, opts.removeEmptyLines, t('t.txtClean.dropEmpty'))),
        h('label', { class: 'checks' }, h('span', {}, opts.stripHtml, t('t.txtClean.stripHtml'))),
        h('label', { class: 'checks' }, h('span', {}, opts.smartQuotes, t('t.txtClean.smartQuotes'))),
        h('label', { class: 'checks' }, h('span', {}, opts.stripAccents, t('t.txtClean.stripAccents'))),
        h('label', { class: 'checks' }, h('span', {}, opts.stripEmoji, t('t.txtClean.stripEmoji'))),
      ),
      inp,
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: clean }, t('t.txtClean.run')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
        h('button', { class: 'btn ghost', onClick: () => out.value && download(new Blob([out.value], { type: 'text/plain' }), 'cleaned.txt') }, t('c.download')),
      ),
      out,
      status,
    );

    function clean() {
      let s = inp.value;
      if (opts.stripHtml.checked) s = s.replace(/<[^>]+>/g, ' ');
      if (opts.smartQuotes.checked) s = s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[—–]/g, '-').replace(/…/g, '...');
      if (opts.stripAccents.checked) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (opts.stripEmoji.checked) s = s.replace(/\p{Extended_Pictographic}/gu, '');
      let lines = s.replace(/\r\n/g, '\n').split('\n');
      if (opts.collapseSpaces.checked) lines = lines.map((l) => l.replace(/[ \t]+/g, ' '));
      if (opts.trimLines.checked) lines = lines.map((l) => l.trim());
      if (opts.removeEmptyLines.checked) lines = lines.filter((l) => l.length > 0);
      out.value = lines.join('\n');
      status.className = 'status ok';
      status.textContent = `${t('c.done')} · ${formatNumber(inp.value.length)} → ${formatNumber(out.value.length)}`;
    }
  },
};

export const textRepeater: Tool = {
  id: 'text-repeater',
  name: 'Text Repeater',
  description: 'Repeat text blocks up to 10,000 times with custom separators and {i} numbering.',
  category: 'Text',
  keywords: ['repeat', 'duplicate', 'multiplier', 'separator', 'template', 'text'],
  icon: '🔁',
  mount(root) {
    const inp = h('textarea', { class: 'code', style: 'min-height:12vh', value: 'Item #{i}', onInput: run });
    const countIn = h('input', { type: 'number', class: 'field', min: '1', max: '10000', value: '10', onInput: run });
    const sepSel = h('select', { onChange: run },
      h('option', { value: '\n' }, t('t.rep.newline')),
      h('option', { value: ' ' }, t('t.rep.space')),
      h('option', { value: ', ' }, t('t.csv.comma')),
      h('option', { value: '' }, t('t.rep.none')),
    );
    const out = h('textarea', { class: 'code', style: 'min-height:20vh', readonly: true });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.rep.times'), countIn),
        h('label', {}, t('t.rep.separator'), sepSel),
      ),
      inp,
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: run }, t('t.rep.repeat')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
        h('button', { class: 'btn ghost', onClick: () => out.value && download(new Blob([out.value], { type: 'text/plain' }), 'repeated.txt') }, t('c.download')),
      ),
      out,
      status,
    );

    function run() {
      const n = Math.max(1, Math.min(10000, Math.round(Number(countIn.value) || 1)));
      const tmpl = inp.value;
      const parts: string[] = [];
      for (let i = 1; i <= n; i++) parts.push(tmpl.replace(/\{i\}/g, String(i)));
      out.value = parts.join(sepSel.value);
      status.className = 'status ok';
      status.textContent = `${t('c.done')} · ${formatNumber(n)} ×`;
    }
    run();
  },
};

export const unicodeConverter: Tool = {
  id: 'unicode-converter',
  name: 'Unicode Converter',
  description: 'Inspect UTF-8/UTF-16 code points and convert text to/from JavaScript, CSS, or HTML Unicode escapes.',
  category: 'Text',
  keywords: ['unicode', 'utf8', 'utf16', 'code point', 'escape', 'unescape', 'hex'],
  icon: '🔣',
  mount(root) {
    const inp = h('textarea', { class: 'code', style: 'min-height:14vh', spellcheck: 'false', value: 'Hello 🌍 नमस्ते', onInput: updateInspect });
    const fmtSel = h('select', {},
      h('option', { value: 'js' }, 'JavaScript (\\uXXXX / \\u{X})'),
      h('option', { value: 'css' }, 'CSS (\\XXXXXX)'),
      h('option', { value: 'html' }, 'HTML Hex (&#xXXXX;)'),
    );
    const out = h('textarea', { class: 'code', style: 'min-height:14vh', readonly: true });
    const codePointsEl = h('textarea', { class: 'code', style: 'min-height:12vh', readonly: true });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      inp,
      h('div', { class: 'panel controls', style: 'margin-top:.6rem' }, h('label', {}, t('c.format'), fmtSel)),
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: encode }, t('t.base64.encode')),
        h('button', { class: 'btn', onClick: decode }, t('t.base64.decode')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
      ),
      out,
      h('h2', { style: 'margin-top:.8rem' }, t('t.unicode.inspect')),
      codePointsEl,
      status,
    );

    function encode() {
      const chars = Array.from(inp.value);
      out.value = chars.map((ch) => {
        const cp = ch.codePointAt(0)!;
        if (fmtSel.value === 'css') return `\\${cp.toString(16).toUpperCase().padStart(4, '0')} `;
        if (fmtSel.value === 'html') return cp > 127 ? `&#x${cp.toString(16).toUpperCase()};` : ch;
        if (cp <= 0x7f) return ch;
        return cp <= 0xffff ? `\\u${cp.toString(16).toUpperCase().padStart(4, '0')}` : `\\u{${cp.toString(16).toUpperCase()}}`;
      }).join('');
      status.className = 'status ok';
      status.textContent = t('c.done');
    }

    function decode() {
      let s = inp.value;
      s = s.replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, hx: string) => String.fromCodePoint(parseInt(hx, 16)));
      s = s.replace(/\\u([0-9a-fA-F]{4})/g, (_, hx: string) => String.fromCharCode(parseInt(hx, 16)));
      s = s.replace(/&#x([0-9a-fA-F]+);/gi, (_, hx: string) => String.fromCodePoint(parseInt(hx, 16)));
      s = s.replace(/&#([0-9]+);/g, (_, d: string) => String.fromCodePoint(parseInt(d, 10)));
      out.value = s;
      status.className = 'status ok';
      status.textContent = t('c.done');
    }

    function updateInspect() {
      const enc = new TextEncoder();
      const lines = Array.from(inp.value).slice(0, 60).map((ch) => {
        const cp = ch.codePointAt(0)!;
        const utf8 = Array.from(enc.encode(ch)).map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
        return `${JSON.stringify(ch)}  U+${cp.toString(16).toUpperCase().padStart(4, '0')}  (dec ${cp})  UTF-8: [${utf8}]`;
      });
      codePointsEl.value = lines.join('\n');
    }
    updateInspect();
    encode();
  },
};

export const textExtractor: Tool = {
  id: 'text-extractor',
  name: 'Text Pattern Extractor',
  description: 'Extract all email addresses, URLs, IP addresses, hashtags, mentions, or numbers from text.',
  category: 'Text',
  keywords: ['extract', 'emails', 'urls', 'links', 'ips', 'hashtags', 'numbers', 'regex'],
  icon: '🧲',
  mount(root) {
    const typeSel = h('select', { onChange: extract },
      h('option', { value: 'emails' }, t('t.extract.emails')),
      h('option', { value: 'urls' }, t('t.extract.urls')),
      h('option', { value: 'ips' }, t('t.extract.ips')),
      h('option', { value: 'numbers' }, t('t.extract.numbers')),
      h('option', { value: 'hashtags' }, t('t.extract.hashtags')),
      h('option', { value: 'mentions' }, t('t.extract.mentions')),
    );
    const dedupeIn = h('input', { type: 'checkbox', checked: true, onChange: extract });
    const sortIn = h('input', { type: 'checkbox', onChange: extract });
    const inp = h('textarea', {
      class: 'code',
      style: 'min-height:18vh',
      value: 'Reach ada@example.com or dev@pocketkit.local. Docs at https://pocketkit.example/docs (#local #privacy) server 192.168.1.10',
      onInput: extract,
    });
    const out = h('textarea', { class: 'code', style: 'min-height:18vh', readonly: true });
    const status = h('div', { class: 'status', role: 'status' });

    const PATTERNS: Record<string, RegExp> = {
      emails: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
      urls: /\bhttps?:\/\/[^\s<>"')\]]+/gi,
      ips: /\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g,
      numbers: /-?\d+(?:\.\d+)?/g,
      hashtags: /(?:^|\s)(#[A-Za-z0-9_]+)/g,
      mentions: /(?:^|\s)(@[A-Za-z0-9_.-]+)/g,
    };

    root.append(
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.extract.kind'), typeSel),
        h('label', { class: 'checks' }, h('span', {}, dedupeIn, t('t.extract.unique'))),
        h('label', { class: 'checks' }, h('span', {}, sortIn, t('t.extract.sort'))),
      ),
      inp,
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: extract }, t('t.extract.run')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
        h('button', { class: 'btn ghost', onClick: () => out.value && download(new Blob([out.value], { type: 'text/plain' }), `${typeSel.value}.txt`) }, t('c.download')),
      ),
      out,
      status,
    );

    function extract() {
      const re = new RegExp(PATTERNS[typeSel.value].source, PATTERNS[typeSel.value].flags);
      let items: string[] = [];
      let m: RegExpExecArray | null;
      while ((m = re.exec(inp.value)) !== null) {
        items.push((m[1] ?? m[0]).trim());
      }
      if (dedupeIn.checked) items = Array.from(new Set(items));
      if (sortIn.checked) items.sort((a, b) => a.localeCompare(b));
      out.value = items.join('\n');
      status.className = items.length ? 'status ok' : 'status';
      status.textContent = t('t.jpath.matches', { count: items.length });
    }
    extract();
  },
};
