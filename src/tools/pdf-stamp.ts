import { PDFDocument, StandardFonts, rgb, degrees, type PDFFont } from 'pdf-lib';
import type { Tool } from '../types';
import { h, dropzone, formatBytes, download, toBlob, baseName } from '../ui';
import { t } from '../i18n';

interface Meta { id: string; name: string; description: string; keywords: string[]; icon: string; suffix: string }
type Built = { nodes: Node[]; apply: (doc: PDFDocument, font: PDFFont) => void };

function make(meta: Meta, build: () => Built): Tool {
  return {
    ...meta, category: 'PDF',
    mount(root) {
      let file: File | undefined, busy = false; const ui = build();
      const info = h('div', { class: 'muted' }), status = h('div', { class: 'status', role: 'status' });
      const panel = h('div', { class: 'panel', hidden: true }, ...ui.nodes, h('div', { class: 'row' }, h('button', { class: 'btn primary', onClick: () => void run() }, t('t.pdfStp.btn'))));
      root.append(dropzone({ accept: '.pdf,application/pdf', multiple: false, title: t('t.pdfStp.dropTitle'), hint: t('t.pdfStp.dropHint'), onFiles: (f) => { file = f[0]; info.textContent = `${f[0].name} · ${formatBytes(f[0].size)}`; panel.hidden = false; status.textContent = ''; } }), info, panel, status,
        h('p', { class: 'fine' }, t('t.pdfStp.note')));
      async function run() {
        if (!file || busy) return; busy = true; status.className = 'status'; status.textContent = t('c.working');
        try {
          const doc = await PDFDocument.load(await file.arrayBuffer()), font = await doc.embedFont(StandardFonts.Helvetica); ui.apply(doc, font);
          const out = await doc.save(); download(toBlob(out, 'application/pdf'), `${baseName(file.name)}-${meta.suffix}.pdf`); status.className = 'status ok'; status.textContent = t('t.imgPdf.done', { size: formatBytes(out.length) });
        } catch (e) { status.className = 'status bad'; status.textContent = e instanceof Error && /encode|WinAnsi/i.test(e.message) ? t('t.pdfStp.badChars') : e instanceof Error ? e.message : t('c.failed'); } finally { busy = false; }
      }
    },
  };
}
const hexRgb = (c: string) => rgb(parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255);

export const pdfWatermark = make({ id: 'pdf-watermark', name: 'PDF Watermark', description: 'Stamp text like DRAFT or CONFIDENTIAL across every page.', keywords: ['watermark', 'stamp', 'draft', 'confidential', 'text', 'pdf'], icon: '💧', suffix: 'watermarked' }, () => {
  let text = 'CONFIDENTIAL', size = 64, opacity = 0.25, diag = true, color = '#c62828';
  const ov = h('span', { class: 'val' }, '25%');
  return {
    nodes: [h('label', {}, t('c.text'), h('input', { class: 'field', value: text, onInput: (e: Event) => (text = (e.target as HTMLInputElement).value) })),
      h('div', { class: 'controls', style: 'margin-top:.6rem' },
        h('label', {}, t('t.pdfStp.fontSize'), h('input', { type: 'number', min: '10', max: '200', value: '64', onInput: (e: Event) => (size = Math.min(200, Math.max(10, Number((e.target as HTMLInputElement).value) || 64))) })),
        h('label', {}, t('t.pdfStp.layout'), h('select', { onChange: (e: Event) => (diag = (e.target as HTMLSelectElement).value === 'd') }, h('option', { value: 'd' }, t('t.pdfStp.diagonal')), h('option', { value: 'h' }, t('t.pdfStp.horizontal')))),
        h('label', {}, t('t.pdfStp.color'), h('input', { type: 'color', value: color, style: 'width:100%;height:2.5rem', onInput: (e: Event) => (color = (e.target as HTMLInputElement).value) })),
        h('label', {}, h('span', {}, t('t.pdfStp.opacity'), ov), h('input', { type: 'range', min: '5', max: '80', value: '25', onInput: (e: Event) => { opacity = Number((e.target as HTMLInputElement).value) / 100; ov.textContent = `${Math.round(opacity * 100)}%`; } })))],
    apply(doc, font) {
      if (!text.trim()) throw new Error(t('t.pdfStp.enterText'));
      const th = diag ? Math.PI / 4 : 0, cs = Math.abs(Math.cos(th)), sn = Math.abs(Math.sin(th)), tw0 = font.widthOfTextAtSize(text, size);
      doc.getPages().forEach((p) => {
        const { width: w, height: ht } = p.getSize();
        const k = Math.min(1, (0.9 * w) / (tw0 * cs + size * sn), (0.9 * ht) / (tw0 * sn + size * cs)), sz = size * k, tw = tw0 * k, c = sz * 0.35, ox = tw / 2;
        const x = w / 2 - (ox * Math.cos(th) - c * Math.sin(th)), y = ht / 2 - (ox * Math.sin(th) + c * Math.cos(th));
        p.drawText(text, { x, y, size: sz, font, color: hexRgb(color), opacity, rotate: degrees((th * 180) / Math.PI) });
      });
    },
  };
});

export const pdfPageNumbers = make({ id: 'pdf-page-numbers', name: 'PDF Page Numbers', description: 'Add page numbers to a PDF in the position and format you choose.', keywords: ['page numbers', 'number', 'pagination', 'footer', 'pdf', 'header'], icon: '🔢', suffix: 'numbered' }, () => {
  let pos = 'bc', fmt = 'n', start = 1, size = 11;
  return {
    nodes: [h('div', { class: 'controls' },
      h('label', {}, t('t.pdfStp.position'), h('select', { onChange: (e: Event) => (pos = (e.target as HTMLSelectElement).value) }, ...[['bc', 't.pdfStp.bc'], ['br', 't.pdfStp.br'], ['bl', 't.pdfStp.bl'], ['tc', 't.pdfStp.tc'], ['tr', 't.pdfStp.tr'], ['tl', 't.pdfStp.tl']].map(([v, l]) => h('option', { value: v }, t(l))))),
      h('label', {}, t('c.format'), h('select', { onChange: (e: Event) => (fmt = (e.target as HTMLSelectElement).value) }, h('option', { value: 'n' }, t('t.pdfStp.fmt1')), h('option', { value: 'p' }, t('t.pdfStp.fmtPage')), h('option', { value: 'o' }, t('t.pdfStp.fmtOf')), h('option', { value: 'd' }, t('t.pdfStp.fmtDash')))),
      h('label', {}, t('t.pdfStp.startAt'), h('input', { type: 'number', min: '0', value: '1', onInput: (e: Event) => (start = Math.max(0, Math.floor(Number((e.target as HTMLInputElement).value) || 0))) })),
      h('label', {}, t('t.pdfStp.fontSize'), h('input', { type: 'number', min: '6', max: '36', value: '11', onInput: (e: Event) => (size = Math.min(36, Math.max(6, Number((e.target as HTMLInputElement).value) || 11))) })))],
    apply(doc, font) {
      const pages = doc.getPages(), n = pages.length;
      pages.forEach((p, i) => {
        const num = start + i, label = fmt === 'p' ? t('t.pdfStp.pageWord', { num }) : fmt === 'o' ? t('t.pdfStp.pageOfWord', { num, total: start + n - 1 }) : fmt === 'd' ? `- ${num} -` : String(num);
        const { width, height } = p.getSize(), tw = font.widthOfTextAtSize(label, size), m = 28;
        const x = pos[1] === 'c' ? (width - tw) / 2 : pos[1] === 'r' ? width - m - tw : m, y = pos[0] === 'b' ? m : height - m - size;
        p.drawText(label, { x, y, size, font, color: rgb(0.15, 0.15, 0.15) });
      });
    },
  };
});
