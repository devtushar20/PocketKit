import { PDFDocument } from 'pdf-lib';
import type * as PdfJsLib from 'pdfjs-dist';
import type { Tool } from '../types';
import { h, dropzone, formatBytes, download, toBlob, baseName } from '../ui';
import { normRectToPdfRect, openPdfJsDoc, renderPdfJsPage } from '../pdf-tools-helper';
import { t } from '../i18n';

export const pdfCrop: Tool = {
  id: 'pdf-crop',
  name: 'Crop PDF',
  description: 'Visually set crop boundaries on PDF pages and apply to one or all pages.',
  category: 'PDF',
  keywords: ['crop', 'trim', 'margins', 'pdf', 'resize', 'cut'],
  icon: '📐',
  mount(root) {
    let rawBytes: Uint8Array | undefined;
    let file: File | undefined;
    let pdfJsDoc: PdfJsLib.PDFDocumentProxy | undefined;
    let pageNum = 1;
    let totalPages = 1;
    let pageRot = 0;
    let crop = { nx: 0.05, ny: 0.05, nw: 0.9, nh: 0.9 };
    let dragStart: { x: number; y: number } | null = null;

    const info = h('div', { class: 'muted' });
    const status = h('div', { class: 'status', role: 'status' });
    const pageLbl = h('span', { class: 'muted', style: 'font-weight:800' });
    const bgCanvas = h('canvas', { class: 'pdf-stage-canvas' }) as HTMLCanvasElement;
    const ovCanvas = h('canvas', { class: 'pdf-overlay-canvas', style: 'cursor:crosshair' }) as HTMLCanvasElement;
    const stage = h('div', { class: 'pdf-stage', hidden: true }, bgCanvas, ovCanvas);
    const applyAllChk = h('input', { type: 'checkbox', checked: true });
    const cropInfo = h('div', { class: 'muted', style: 'font-size:.86rem' });
    const saveBtn = h('button', { class: 'btn primary', type: 'button', onClick: () => void applyCrop() }, t('t.pdfCrop.btn'));

    const controls = h(
      'div',
      { class: 'toolbar', hidden: true, style: 'margin-top:.75rem' },
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => void goPage(pageNum - 1) }, '‹'),
      pageLbl,
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => void goPage(pageNum + 1) }, '›'),
      h('button', { class: 'btn small ghost', type: 'button', onClick: () => { crop = { nx: 0.05, ny: 0.05, nw: 0.9, nh: 0.9 }; paintOverlay(); } }, t('c.reset')),
      h('label', { style: 'display:inline-flex;align-items:center;gap:6px;margin-inline-start:auto' }, applyAllChk, t('t.pdfCrop.allPages')),
      saveBtn,
    );

    const drop = dropzone({
      accept: '.pdf,application/pdf',
      multiple: false,
      title: t('t.pdfCrop.dropTitle'),
      hint: t('t.pdfCrop.dropHint'),
      onFiles: (files) => void load(files[0]),
    });

    root.append(drop, info, controls, stage, cropInfo, status);

    function ptNorm(e: PointerEvent) {
      const r = ovCanvas.getBoundingClientRect();
      return {
        x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
        y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
      };
    }

    ovCanvas.addEventListener('pointerdown', (e) => {
      ovCanvas.setPointerCapture(e.pointerId);
      dragStart = ptNorm(e);
    });
    ovCanvas.addEventListener('pointermove', (e) => {
      if (!dragStart) return;
      const p = ptNorm(e);
      const nx = Math.min(dragStart.x, p.x);
      const ny = Math.min(dragStart.y, p.y);
      const nw = Math.max(0.04, Math.abs(p.x - dragStart.x));
      const nh = Math.max(0.04, Math.abs(p.y - dragStart.y));
      crop = { nx, ny, nw: Math.min(1 - nx, nw), nh: Math.min(1 - ny, nh) };
      paintOverlay();
    });
    ovCanvas.addEventListener('pointerup', () => { dragStart = null; });

    function paintOverlay() {
      const w = ovCanvas.width;
      const hPx = ovCanvas.height;
      const ctx = ovCanvas.getContext('2d');
      if (!ctx || !w || !hPx) return;
      ctx.clearRect(0, 0, w, hPx);
      const rx = crop.nx * w;
      const ry = crop.ny * hPx;
      const rw = crop.nw * w;
      const rh = crop.nh * hPx;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(0, 0, w, ry);
      ctx.fillRect(0, ry + rh, w, hPx - ry - rh);
      ctx.fillRect(0, ry, rx, rh);
      ctx.fillRect(rx + rw, ry, w - rx - rw, rh);
      ctx.strokeStyle = '#ffe39a';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 5]);
      ctx.strokeRect(rx, ry, rw, rh);
      cropInfo.textContent = t('t.pdfCrop.area', { w: Math.round(crop.nw * 100), h: Math.round(crop.nh * 100) });
    }

    async function goPage(next: number) {
      if (!pdfJsDoc) return;
      pageNum = Math.min(totalPages, Math.max(1, next));
      pageLbl.textContent = `${pageNum} / ${totalPages}`;
      const res = await renderPdfJsPage(pdfJsDoc, pageNum, bgCanvas, 780, true);
      pageRot = res.rotation;
      ovCanvas.width = res.width;
      ovCanvas.height = res.height;
      paintOverlay();
    }

    async function load(f: File) {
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
        controls.hidden = false;
        stage.hidden = false;
        await goPage(1);
        status.textContent = '';
      } catch {
        rawBytes = undefined;
        controls.hidden = true;
        stage.hidden = true;
        info.textContent = '';
        status.className = 'status bad';
        status.textContent = t('c.cannotReadPdf');
      }
    }

    async function applyCrop() {
      if (!rawBytes || !file) return;
      saveBtn.disabled = true;
      status.className = 'status';
      status.textContent = t('c.working');
      try {
        const doc = await PDFDocument.load(rawBytes);
        const targetPages = applyAllChk.checked ? doc.getPages() : [doc.getPage(pageNum - 1)];
        for (const pg of targetPages) {
          const box = pg.getCropBox() || pg.getMediaBox();
          const rect = normRectToPdfRect(box, pg.getRotation().angle || pageRot, crop.nx, crop.ny, crop.nw, crop.nh);
          pg.setCropBox(rect.x, rect.y, rect.width, rect.height);
          pg.setMediaBox(rect.x, rect.y, rect.width, rect.height);
        }
        const out = await doc.save();
        download(toBlob(out, 'application/pdf'), `${baseName(file.name)}-cropped.pdf`);
        status.className = 'status ok';
        status.textContent = t('t.imgPdf.done', { size: formatBytes(out.length) });
      } catch {
        status.className = 'status bad';
        status.textContent = t('c.cannotReadPdf');
      } finally {
        saveBtn.disabled = false;
      }
    }

    return () => { void pdfJsDoc?.destroy(); };
  },
};
