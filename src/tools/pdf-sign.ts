import { PDFDocument } from 'pdf-lib';
import type * as PdfJsLib from 'pdfjs-dist';
import type { Tool } from '../types';
import { h, dropzone, formatBytes, download, toBlob, baseName } from '../ui';
import { openPdfJsDoc, renderPdfJsPage } from '../pdf-tools-helper';
import { t, formatNumber } from '../i18n';

interface PlacedSig {
  page: number; // 1-based
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  pngBytes: Uint8Array;
  previewUrl: string;
}

export const pdfSign: Tool = {
  id: 'pdf-sign',
  name: 'Sign PDF',
  description: 'Draw, type, or upload a signature and place it anywhere on a PDF.',
  category: 'PDF',
  keywords: ['sign', 'signature', 'esign', 'pdf', 'draw', 'type', 'stamp'],
  icon: '✒️',
  mount(root) {
    let rawBytes: Uint8Array | undefined;
    let file: File | undefined;
    let pdfJsDoc: PdfJsLib.PDFDocumentProxy | undefined;
    let pageNum = 1;
    let totalPages = 1;
    let sigMode: 'draw' | 'type' | 'upload' = 'draw';
    let currentSigPng: Uint8Array | undefined;
    let currentSigAspect = 2.8;
    let currentSigUrl = '';
    const placements: PlacedSig[] = [];

    const info = h('div', { class: 'muted' });
    const status = h('div', { class: 'status', role: 'status' });
    const pageLbl = h('span', { class: 'muted', style: 'font-weight:800' });

    // Signature Builder UI
    const sigColor = h('input', { type: 'color', value: '#152238' });
    const padCanvas = h('canvas', { class: 'sig-pad', width: '440', height: '150' }) as HTMLCanvasElement;
    const padCtx = padCanvas.getContext('2d')!;
    let drawing = false;

    const typeInput = h('input', { class: 'field', type: 'text', placeholder: t('t.pdfSign.typePh'), value: 'PocketKit' });
    const fontSel = h(
      'select',
      { class: 'field', style: 'width:auto' },
      h('option', { value: 'italic 54px Georgia, serif' }, 'Classic Serif'),
      h('option', { value: 'bold italic 52px "Segoe Script", "Brush Script MT", cursive' }, 'Script'),
      h('option', { value: '800 46px system-ui, sans-serif' }, 'Modern Sans'),
    );
    const typePreview = h('img', { class: 'sig-preview-img', alt: 'Signature preview' }) as HTMLImageElement;
    const upInput = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'sr-only', tabindex: '-1' });

    const drawPane = h('div', { class: 'sig-pane' }, padCanvas, h('div', { class: 'row' }, h('button', { class: 'btn small secondary', type: 'button', onClick: clearPad }, t('c.clear'))));
    const typePane = h('div', { class: 'sig-pane', hidden: true }, h('div', { class: 'controls' }, typeInput, fontSel), typePreview);
    const uploadPane = h('div', { class: 'sig-pane', hidden: true }, upInput, h('button', { class: 'btn secondary', type: 'button', onClick: () => upInput.click() }, t('t.pdfSign.pickImg')));

    const modeTabs: ['draw' | 'type' | 'upload', HTMLButtonElement][] = [
      ['draw', h('button', { class: 'chip on', type: 'button', onClick: () => switchMode('draw') }, t('t.pdfSign.tabDraw'))],
      ['type', h('button', { class: 'chip', type: 'button', onClick: () => switchMode('type') }, t('t.pdfSign.tabType'))],
      ['upload', h('button', { class: 'chip', type: 'button', onClick: () => switchMode('upload') }, t('t.pdfSign.tabUpload'))],
    ];

    function clearPad() {
      padCtx.clearRect(0, 0, padCanvas.width, padCanvas.height);
      currentSigPng = undefined;
      currentSigUrl = '';
    }

    async function padToPng() {
      const blob = await new Promise<Blob | null>((r) => padCanvas.toBlob(r, 'image/png'));
      if (!blob) return;
      currentSigPng = new Uint8Array(await blob.arrayBuffer());
      currentSigAspect = padCanvas.width / padCanvas.height;
      currentSigUrl = padCanvas.toDataURL('image/png');
    }

    padCanvas.addEventListener('pointerdown', (e) => {
      padCanvas.setPointerCapture(e.pointerId);
      drawing = true;
      const r = padCanvas.getBoundingClientRect();
      padCtx.strokeStyle = sigColor.value;
      padCtx.lineWidth = 3.2;
      padCtx.lineCap = 'round';
      padCtx.lineJoin = 'round';
      padCtx.beginPath();
      padCtx.moveTo(((e.clientX - r.left) / r.width) * padCanvas.width, ((e.clientY - r.top) / r.height) * padCanvas.height);
    });
    padCanvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const r = padCanvas.getBoundingClientRect();
      padCtx.lineTo(((e.clientX - r.left) / r.width) * padCanvas.width, ((e.clientY - r.top) / r.height) * padCanvas.height);
      padCtx.stroke();
    });
    padCanvas.addEventListener('pointerup', () => {
      if (!drawing) return;
      drawing = false;
      void padToPng();
    });

    async function renderTypedSig() {
      const c = document.createElement('canvas');
      c.width = 480;
      c.height = 140;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = sigColor.value;
      ctx.font = fontSel.value;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(typeInput.value || 'Signature', c.width / 2, c.height / 2);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
      if (!blob) return;
      currentSigPng = new Uint8Array(await blob.arrayBuffer());
      currentSigAspect = c.width / c.height;
      currentSigUrl = c.toDataURL('image/png');
      typePreview.src = currentSigUrl;
    }

    typeInput.addEventListener('input', () => { if (sigMode === 'type') void renderTypedSig(); });
    fontSel.addEventListener('change', () => { if (sigMode === 'type') void renderTypedSig(); });
    sigColor.addEventListener('input', () => { if (sigMode === 'type') void renderTypedSig(); });
    upInput.addEventListener('change', async () => {
      const f = upInput.files?.[0];
      upInput.value = '';
      if (!f) return;
      const bmp = await createImageBitmap(f);
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      c.getContext('2d')!.drawImage(bmp, 0, 0);
      bmp.close();
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
      if (!blob) return;
      currentSigPng = new Uint8Array(await blob.arrayBuffer());
      currentSigAspect = c.width / c.height;
      currentSigUrl = c.toDataURL('image/png');
      status.className = 'status ok';
      status.textContent = t('t.pdfSign.readyClick');
    });

    function switchMode(next: 'draw' | 'type' | 'upload') {
      sigMode = next;
      drawPane.hidden = next !== 'draw';
      typePane.hidden = next !== 'type';
      uploadPane.hidden = next !== 'upload';
      modeTabs.forEach(([m, b]) => b.classList.toggle('on', m === next));
      if (next === 'type') void renderTypedSig();
      else if (next === 'draw') void padToPng();
    }

    const sizeInp = h('input', { type: 'range', min: '12', max: '55', value: '26' });
    const bgCanvas = h('canvas', { class: 'pdf-stage-canvas' }) as HTMLCanvasElement;
    const ovCanvas = h('canvas', { class: 'pdf-overlay-canvas', style: 'cursor:crosshair' }) as HTMLCanvasElement;
    const stage = h('div', { class: 'pdf-stage', hidden: true }, bgCanvas, ovCanvas);
    const saveBtn = h('button', { class: 'btn primary', type: 'button', disabled: true, onClick: () => void exportPdf() }, t('t.pdfSign.btn'));

    const pageControls = h(
      'div',
      { class: 'toolbar', hidden: true, style: 'margin-top:.75rem' },
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => void goPage(pageNum - 1) }, '‹'),
      pageLbl,
      h('button', { class: 'btn small secondary', type: 'button', onClick: () => void goPage(pageNum + 1) }, '›'),
      h('button', { class: 'btn small ghost', type: 'button', onClick: () => { placements.pop(); paintOverlay(); } }, t('t.pdfSign.undo')),
      h('span', { class: 'spacer' }),
      saveBtn,
    );

    const sigBox = h(
      'div',
      { class: 'panel', hidden: true },
      h('div', { class: 'seg' }, ...modeTabs.map(([, b]) => b)),
      h('div', { class: 'row', style: 'margin-bottom:.6rem;align-items:center' }, h('label', { style: 'display:inline-flex;align-items:center;gap:6px' }, t('t.pdfSign.color'), sigColor), h('label', { style: 'display:inline-flex;align-items:center;gap:6px' }, t('t.pdfSign.width'), sizeInp)),
      drawPane,
      typePane,
      uploadPane,
      h('p', { class: 'muted', style: 'font-size:.86rem;margin-top:.5rem' }, t('t.pdfSign.placeHint')),
    );

    ovCanvas.addEventListener('click', (e) => {
      if (!currentSigPng || !ovCanvas.width) {
        status.className = 'status bad';
        status.textContent = t('t.pdfSign.createFirst');
        return;
      }
      const r = ovCanvas.getBoundingClientRect();
      const nw = Number(sizeInp.value) / 100;
      const nh = (nw * (ovCanvas.width / ovCanvas.height)) / currentSigAspect;
      const cx = (e.clientX - r.left) / r.width;
      const cy = (e.clientY - r.top) / r.height;
      const nx = Math.min(1 - nw, Math.max(0, cx - nw / 2));
      const ny = Math.min(1 - nh, Math.max(0, cy - nh / 2));
      placements.push({ page: pageNum, nx, ny, nw, nh, pngBytes: currentSigPng, previewUrl: currentSigUrl });
      paintOverlay();
    });

    async function paintOverlay() {
      const ctx = ovCanvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, ovCanvas.width, ovCanvas.height);
      for (const pl of placements.filter((x) => x.page === pageNum)) {
        const img = new Image();
        img.src = pl.previewUrl;
        await img.decode().catch(() => {});
        const rx = pl.nx * ovCanvas.width;
        const ry = pl.ny * ovCanvas.height;
        const rw = pl.nw * ovCanvas.width;
        const rh = pl.nh * ovCanvas.height;
        ctx.drawImage(img, rx, ry, rw, rh);
        ctx.strokeStyle = 'rgba(45,75,255,.55)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(rx, ry, rw, rh);
      }
      saveBtn.disabled = placements.length === 0;
      status.className = 'status';
      status.textContent = placements.length ? t('t.pdfSign.count', { count: formatNumber(placements.length) }) : '';
    }

    async function goPage(next: number) {
      if (!pdfJsDoc) return;
      pageNum = Math.min(totalPages, Math.max(1, next));
      pageLbl.textContent = `${pageNum} / ${totalPages}`;
      const res = await renderPdfJsPage(pdfJsDoc, pageNum, bgCanvas, 780, true);
      ovCanvas.width = res.width;
      ovCanvas.height = res.height;
      await paintOverlay();
    }

    const drop = dropzone({
      accept: '.pdf,application/pdf',
      multiple: false,
      title: t('t.pdfSign.dropTitle'),
      onFiles: (files) => void load(files[0]),
    });

    root.append(drop, info, sigBox, pageControls, stage, status);

    async function load(f: File) {
      placements.length = 0;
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
        sigBox.hidden = false;
        pageControls.hidden = false;
        stage.hidden = false;
        await goPage(1);
        status.textContent = '';
      } catch {
        rawBytes = undefined;
        sigBox.hidden = pageControls.hidden = stage.hidden = true;
        info.textContent = '';
        status.className = 'status bad';
        status.textContent = t('c.cannotReadPdf');
      }
    }

    async function exportPdf() {
      if (!rawBytes || !file || placements.length === 0) return;
      saveBtn.disabled = true;
      status.className = 'status';
      status.textContent = t('c.working');
      try {
        const doc = await PDFDocument.load(rawBytes);
        for (const pl of placements) {
          const pg = doc.getPage(pl.page - 1);
          const png = await doc.embedPng(pl.pngBytes);
          const pw = pg.getWidth();
          const ph = pg.getHeight();
          const w = pl.nw * pw;
          const hPt = pl.nh * ph;
          const x = pl.nx * pw;
          const y = (1 - pl.ny - pl.nh) * ph;
          pg.drawImage(png, { x, y, width: w, height: hPt });
        }
        const out = await doc.save();
        download(toBlob(out, 'application/pdf'), `${baseName(file.name)}-signed.pdf`);
        status.className = 'status ok';
        status.textContent = t('t.imgPdf.done', { size: formatBytes(out.length) });
      } catch {
        status.className = 'status bad';
        status.textContent = t('c.cannotReadPdf');
      } finally {
        saveBtn.disabled = placements.length === 0;
      }
    }

    return () => { void pdfJsDoc?.destroy(); };
  },
};
