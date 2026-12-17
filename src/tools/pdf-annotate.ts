import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type * as PdfJsLib from 'pdfjs-dist';
import type { Tool } from '../types';
import { h, dropzone, formatBytes, download, toBlob, baseName } from '../ui';
import { openPdfJsDoc, renderPdfJsPage } from '../pdf-tools-helper';
import { t, formatNumber } from '../i18n';

type ToolKind = 'highlight' | 'draw' | 'text' | 'comment';

type AnnItem =
  | { kind: 'highlight'; page: number; nx: number; ny: number; nw: number; nh: number; color: string }
  | { kind: 'draw'; page: number; pts: [number, number][]; color: string; size: number }
  | { kind: 'text'; page: number; nx: number; ny: number; text: string; color: string; fontSize: number }
  | { kind: 'comment'; page: number; nx: number; ny: number; text: string; color: string };

function hexToRgb01(hex: string) {
  const n = parseInt(hex.replace('#', ''), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export const pdfAnnotate: Tool = {
  id: 'pdf-annotate',
  name: 'Annotate PDF',
  description: 'Highlight text, draw freehand, add text, and attach comments directly onto a PDF.',
  category: 'PDF',
  keywords: ['annotate', 'highlight', 'draw', 'text', 'comment', 'markup', 'pdf'],
  icon: '🖍️',
  mount(root) {
    let rawBytes: Uint8Array | undefined;
    let file: File | undefined;
    let pdfJsDoc: PdfJsLib.PDFDocumentProxy | undefined;
    let pageNum = 1;
    let totalPages = 1;
    let mode: ToolKind = 'highlight';
    const anns: AnnItem[] = [];
    let draftRect: { x1: number; y1: number; x2: number; y2: number } | null = null;
    let draftStroke: [number, number][] | null = null;

    const info = h('div', { class: 'muted' });
    const status = h('div', { class: 'status', role: 'status' });
    const pageLbl = h('span', { class: 'muted', style: 'font-weight:800' });
    const colorInp = h('input', { type: 'color', value: '#ffe047' });
    const textInp = h('input', { class: 'field', type: 'text', placeholder: t('t.pdfAnn.textPh'), value: 'Note' });
    const bgCanvas = h('canvas', { class: 'pdf-stage-canvas' }) as HTMLCanvasElement;
    const ovCanvas = h('canvas', { class: 'pdf-overlay-canvas', style: 'cursor:crosshair' }) as HTMLCanvasElement;
    const stage = h('div', { class: 'pdf-stage', hidden: true }, bgCanvas, ovCanvas);
    const saveBtn = h('button', { class: 'btn primary', type: 'button', disabled: true, onClick: () => void exportPdf() }, t('t.pdfAnn.btn'));

    const toolBtns: [ToolKind, HTMLButtonElement][] = [
      ['highlight', h('button', { class: 'chip on', type: 'button', onClick: () => setMode('highlight') }, t('t.pdfAnn.highlight'))],
      ['draw', h('button', { class: 'chip', type: 'button', onClick: () => setMode('draw') }, t('t.pdfAnn.draw'))],
      ['text', h('button', { class: 'chip', type: 'button', onClick: () => setMode('text') }, t('t.pdfAnn.text'))],
      ['comment', h('button', { class: 'chip', type: 'button', onClick: () => setMode('comment') }, t('t.pdfAnn.comment'))],
    ];

    function setMode(next: ToolKind) {
      mode = next;
      if (next === 'highlight') colorInp.value = '#ffe047';
      else if (next === 'comment') colorInp.value = '#f59f00';
      else if (colorInp.value === '#ffe047') colorInp.value = '#e03131';
      toolBtns.forEach(([m, b]) => b.classList.toggle('on', m === next));
    }

    const panel = h(
      'div',
      { class: 'panel', hidden: true },
      h('div', { class: 'seg' }, ...toolBtns.map(([, b]) => b)),
      h('div', { class: 'controls' }, h('label', {}, t('t.pdfSign.color'), colorInp), h('label', {}, t('t.pdfAnn.label'), textInp)),
      h(
        'div',
        { class: 'toolbar', style: 'margin-top:.75rem' },
        h('button', { class: 'btn small secondary', type: 'button', onClick: () => void goPage(pageNum - 1) }, '‹'),
        pageLbl,
        h('button', { class: 'btn small secondary', type: 'button', onClick: () => void goPage(pageNum + 1) }, '›'),
        h('button', { class: 'btn small ghost', type: 'button', onClick: () => { anns.pop(); paintOverlay(); } }, t('t.pdfSign.undo')),
        h('span', { class: 'spacer' }),
        saveBtn,
      ),
    );

    function pt(e: PointerEvent): [number, number] {
      const r = ovCanvas.getBoundingClientRect();
      return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
    }

    ovCanvas.addEventListener('pointerdown', (e) => {
      const [x, y] = pt(e);
      if (mode === 'text' || mode === 'comment') {
        const msg = textInp.value.trim();
        if (!msg) { status.className = 'status bad'; status.textContent = t('t.pdfAnn.enterText'); return; }
        if (mode === 'text') anns.push({ kind: 'text', page: pageNum, nx: x, ny: y, text: msg, color: colorInp.value, fontSize: 16 });
        else anns.push({ kind: 'comment', page: pageNum, nx: x, ny: y, text: msg, color: colorInp.value });
        paintOverlay();
        return;
      }
      ovCanvas.setPointerCapture(e.pointerId);
      if (mode === 'highlight') draftRect = { x1: x, y1: y, x2: x, y2: y };
      else if (mode === 'draw') draftStroke = [[x, y]];
    });

    ovCanvas.addEventListener('pointermove', (e) => {
      if (!draftRect && !draftStroke) return;
      const [x, y] = pt(e);
      if (draftRect) { draftRect.x2 = x; draftRect.y2 = y; }
      if (draftStroke) draftStroke.push([x, y]);
      paintOverlay();
    });

    ovCanvas.addEventListener('pointerup', () => {
      if (draftRect) {
        const nx = Math.min(draftRect.x1, draftRect.x2);
        const ny = Math.min(draftRect.y1, draftRect.y2);
        const nw = Math.abs(draftRect.x2 - draftRect.x1);
        const nh = Math.abs(draftRect.y2 - draftRect.y1);
        if (nw > 0.01 && nh > 0.01) anns.push({ kind: 'highlight', page: pageNum, nx, ny, nw, nh, color: colorInp.value });
        draftRect = null;
      }
      if (draftStroke) {
        if (draftStroke.length > 1) anns.push({ kind: 'draw', page: pageNum, pts: draftStroke, color: colorInp.value, size: 3 });
        draftStroke = null;
      }
      paintOverlay();
    });

    function paintOverlay() {
      const ctx = ovCanvas.getContext('2d');
      const w = ovCanvas.width;
      const hPx = ovCanvas.height;
      if (!ctx || !w || !hPx) return;
      ctx.clearRect(0, 0, w, hPx);

      for (const a of anns.filter((x) => x.page === pageNum)) {
        if (a.kind === 'highlight') {
          ctx.fillStyle = a.color;
          ctx.globalAlpha = 0.4;
          ctx.fillRect(a.nx * w, a.ny * hPx, a.nw * w, a.nh * hPx);
          ctx.globalAlpha = 1;
        } else if (a.kind === 'draw') {
          ctx.strokeStyle = a.color;
          ctx.lineWidth = a.size;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          a.pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px * w, py * hPx) : ctx.lineTo(px * w, py * hPx)));
          ctx.stroke();
        } else if (a.kind === 'text') {
          ctx.fillStyle = a.color;
          ctx.font = `700 ${Math.round(a.fontSize * (w / 600))}px sans-serif`;
          ctx.fillText(a.text, a.nx * w, a.ny * hPx);
        } else {
          const cx = a.nx * w;
          const cy = a.ny * hPx;
          ctx.fillStyle = a.color;
          ctx.fillRect(cx - 8, cy - 8, 16, 16);
          ctx.strokeStyle = '#202020';
          ctx.lineWidth = 2;
          ctx.strokeRect(cx - 8, cy - 8, 16, 16);
          ctx.fillStyle = '#202020';
          ctx.font = '700 12px sans-serif';
          ctx.fillText(a.text, cx + 12, cy + 4);
        }
      }
      if (draftRect) {
        ctx.fillStyle = colorInp.value;
        ctx.globalAlpha = 0.35;
        ctx.fillRect(Math.min(draftRect.x1, draftRect.x2) * w, Math.min(draftRect.y1, draftRect.y2) * hPx, Math.abs(draftRect.x2 - draftRect.x1) * w, Math.abs(draftRect.y2 - draftRect.y1) * hPx);
        ctx.globalAlpha = 1;
      }
      if (draftStroke && draftStroke.length > 1) {
        ctx.strokeStyle = colorInp.value;
        ctx.lineWidth = 3;
        ctx.beginPath();
        draftStroke.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px * w, py * hPx) : ctx.lineTo(px * w, py * hPx)));
        ctx.stroke();
      }
      saveBtn.disabled = anns.length === 0;
      status.className = 'status';
      status.textContent = anns.length ? t('t.pdfAnn.count', { count: formatNumber(anns.length) }) : '';
    }

    async function goPage(next: number) {
      if (!pdfJsDoc) return;
      pageNum = Math.min(totalPages, Math.max(1, next));
      pageLbl.textContent = `${pageNum} / ${totalPages}`;
      const res = await renderPdfJsPage(pdfJsDoc, pageNum, bgCanvas, 780, true);
      ovCanvas.width = res.width;
      ovCanvas.height = res.height;
      paintOverlay();
    }

    const drop = dropzone({
      accept: '.pdf,application/pdf',
      multiple: false,
      title: t('t.pdfAnn.dropTitle'),
      onFiles: (files) => void load(files[0]),
    });

    root.append(drop, info, panel, stage, status);

    async function load(f: File) {
      anns.length = 0;
      status.className = 'status';
      status.textContent = t('c.reading');
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        await PDFDocument.load(bytes);
        await pdfJsDoc?.destroy();
        pdfJsDoc = await openPdfJsDoc(bytes);
        rawBytes = bytes;
        file = f;
        totalPages = pdfJsDoc.numPages;
        info.textContent = t('t.pdfRot.info', { name: f.name, pages: totalPages, size: formatBytes(f.size) });
        panel.hidden = stage.hidden = false;
        await goPage(1);
        status.textContent = '';
      } catch {
        rawBytes = undefined;
        panel.hidden = stage.hidden = true;
        info.textContent = '';
        status.className = 'status bad';
        status.textContent = t('c.cannotReadPdf');
      }
    }

    async function exportPdf() {
      if (!rawBytes || !file || anns.length === 0) return;
      saveBtn.disabled = true;
      status.className = 'status';
      status.textContent = t('c.working');
      try {
        const doc = await PDFDocument.load(rawBytes);
        const font = await doc.embedFont(StandardFonts.HelveticaBold);
        for (const a of anns) {
          const pg = doc.getPage(a.page - 1);
          const pw = pg.getWidth();
          const ph = pg.getHeight();
          if (a.kind === 'highlight') {
            pg.drawRectangle({ x: a.nx * pw, y: (1 - a.ny - a.nh) * ph, width: a.nw * pw, height: a.nh * ph, color: hexToRgb01(a.color), opacity: 0.38 });
          } else if (a.kind === 'draw') {
            const col = hexToRgb01(a.color);
            for (let i = 1; i < a.pts.length; i++) {
              const [x1, y1] = a.pts[i - 1];
              const [x2, y2] = a.pts[i];
              pg.drawLine({ start: { x: x1 * pw, y: (1 - y1) * ph }, end: { x: x2 * pw, y: (1 - y2) * ph }, thickness: 2, color: col });
            }
          } else if (a.kind === 'text') {
            pg.drawText(a.text, { x: a.nx * pw, y: (1 - a.ny) * ph, size: 14, font, color: hexToRgb01(a.color) });
          } else {
            const cx = a.nx * pw;
            const cy = (1 - a.ny) * ph;
            pg.drawRectangle({ x: cx - 6, y: cy - 6, width: 12, height: 12, color: hexToRgb01(a.color), borderColor: rgb(0.12, 0.12, 0.12), borderWidth: 1 });
            pg.drawText(a.text, { x: cx + 10, y: cy - 4, size: 11, font, color: rgb(0.12, 0.12, 0.12) });
          }
        }
        const out = await doc.save();
        download(toBlob(out, 'application/pdf'), `${baseName(file.name)}-annotated.pdf`);
        status.className = 'status ok';
        status.textContent = t('t.imgPdf.done', { size: formatBytes(out.length) });
      } catch {
        status.className = 'status bad';
        status.textContent = t('c.cannotReadPdf');
      } finally {
        saveBtn.disabled = anns.length === 0;
      }
    }

    return () => { void pdfJsDoc?.destroy(); };
  },
};
