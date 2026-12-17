import { PDFDocument } from 'pdf-lib';
import type * as PdfJsLib from 'pdfjs-dist';
import type { Tool } from '../types';
import { h, dropzone, formatBytes, download, toBlob, baseName } from '../ui';
import { extractPageTextAndBoxes, openPdfJsDoc, renderPdfJsPage } from '../pdf-tools-helper';
import { t, formatNumber } from '../i18n';

interface RedactBox {
  page: number; // 1-based
  nx: number;
  ny: number;
  nw: number;
  nh: number;
}

export const pdfRedact: Tool = {
  id: 'pdf-redact',
  name: 'Redact PDF',
  description: 'Permanently remove sensitive text or areas from PDF pages so content cannot be recovered.',
  category: 'PDF',
  keywords: ['redact', 'censor', 'remove text', 'privacy', 'blackout', 'sanitize', 'pdf'],
  icon: '⬛',
  mount(root) {
    let rawBytes: Uint8Array | undefined;
    let file: File | undefined;
    let pdfJsDoc: PdfJsLib.PDFDocumentProxy | undefined;
    let pageNum = 1;
    let totalPages = 1;
    const boxes: RedactBox[] = [];
    let dragStart: { x: number; y: number } | null = null;
    let dragCur: { x: number; y: number } | null = null;

    const info = h('div', { class: 'muted' });
    const progress = h('div', { class: 'meter', hidden: true }, h('i', { style: 'width:0%' }));
    const barFill = progress.firstElementChild as HTMLElement;
    const findInp = h('input', { class: 'field', type: 'search', placeholder: t('t.pdfRed.findPh') });
    const pageLbl = h('span', { class: 'muted', style: 'font-weight:800' });
    const bgCanvas = h('canvas', { class: 'pdf-stage-canvas' }) as HTMLCanvasElement;
    const ovCanvas = h('canvas', { class: 'pdf-overlay-canvas', style: 'cursor:crosshair' }) as HTMLCanvasElement;
    const stage = h('div', { class: 'pdf-stage', hidden: true }, bgCanvas, ovCanvas);
    const status = h('div', { class: 'status', role: 'status' });
    const applyBtn = h('button', { class: 'btn primary', type: 'button', disabled: true, onClick: () => void applyRedactions() }, t('t.pdfRed.btn'));

    const controls = h(
      'div',
      { class: 'panel', hidden: true },
      h(
        'div',
        { class: 'row' },
        findInp,
        h('button', { class: 'btn secondary', type: 'button', onClick: () => void markMatchingText() }, t('t.pdfRed.markText')),
      ),
      h(
        'div',
        { class: 'toolbar', style: 'margin-top:.75rem' },
        h('button', { class: 'btn small secondary', type: 'button', onClick: () => void goPage(pageNum - 1) }, '‹'),
        pageLbl,
        h('button', { class: 'btn small secondary', type: 'button', onClick: () => void goPage(pageNum + 1) }, '›'),
        h('button', { class: 'btn small ghost', type: 'button', onClick: () => { boxes.pop(); paintOverlay(); } }, t('t.pdfSign.undo')),
        h('button', { class: 'btn small ghost', type: 'button', onClick: () => { boxes.length = 0; paintOverlay(); } }, t('c.clear')),
        h('span', { class: 'spacer' }),
        applyBtn,
      ),
    );

    const drop = dropzone({
      accept: '.pdf,application/pdf',
      multiple: false,
      title: t('t.pdfRed.dropTitle'),
      hint: t('t.pdfRed.dropHint'),
      onFiles: (files) => void load(files[0]),
    });

    root.append(drop, info, progress, controls, stage, status, h('p', { class: 'fine' }, t('t.pdfRed.note')));

    function pt(e: PointerEvent) {
      const r = ovCanvas.getBoundingClientRect();
      return {
        x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
        y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
      };
    }

    ovCanvas.addEventListener('pointerdown', (e) => {
      ovCanvas.setPointerCapture(e.pointerId);
      dragStart = pt(e);
      dragCur = dragStart;
    });
    ovCanvas.addEventListener('pointermove', (e) => {
      if (!dragStart) return;
      dragCur = pt(e);
      paintOverlay();
    });
    ovCanvas.addEventListener('pointerup', () => {
      if (dragStart && dragCur) {
        const nx = Math.min(dragStart.x, dragCur.x);
        const ny = Math.min(dragStart.y, dragCur.y);
        const nw = Math.abs(dragCur.x - dragStart.x);
        const nh = Math.abs(dragCur.y - dragStart.y);
        if (nw > 0.008 && nh > 0.008) boxes.push({ page: pageNum, nx, ny, nw, nh });
      }
      dragStart = dragCur = null;
      paintOverlay();
    });

    function paintOverlay() {
      const ctx = ovCanvas.getContext('2d');
      const w = ovCanvas.width;
      const hPx = ovCanvas.height;
      if (!ctx || !w || !hPx) return;
      ctx.clearRect(0, 0, w, hPx);

      ctx.fillStyle = '#000000';
      for (const b of boxes.filter((x) => x.page === pageNum)) {
        ctx.fillRect(b.nx * w, b.ny * hPx, b.nw * w, b.nh * hPx);
        ctx.strokeStyle = '#ff4d4f';
        ctx.lineWidth = 2;
        ctx.strokeRect(b.nx * w, b.ny * hPx, b.nw * w, b.nh * hPx);
      }
      if (dragStart && dragCur) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
        ctx.fillRect(Math.min(dragStart.x, dragCur.x) * w, Math.min(dragStart.y, dragCur.y) * hPx, Math.abs(dragCur.x - dragStart.x) * w, Math.abs(dragCur.y - dragStart.y) * hPx);
      }
      applyBtn.disabled = boxes.length === 0;
      status.className = 'status';
      status.textContent = boxes.length ? t('t.pdfRed.count', { count: formatNumber(boxes.length) }) : '';
    }

    async function markMatchingText() {
      if (!pdfJsDoc) return;
      const needle = findInp.value.trim().toLowerCase();
      if (!needle) return;
      let added = 0;
      for (let p = 1; p <= totalPages; p++) {
        const { items } = await extractPageTextAndBoxes(pdfJsDoc, p);
        for (const it of items) {
          if (it.text.toLowerCase().includes(needle)) {
            boxes.push({ page: p, nx: it.nx, ny: it.ny, nw: it.nw, nh: it.nh });
            added++;
          }
        }
      }
      paintOverlay();
      status.className = added > 0 ? 'status ok' : 'status bad';
      status.textContent = added > 0
        ? t('t.pdfRed.marked', { count: formatNumber(added) })
        : t('t.pdfRed.noMatch');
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

    async function load(f: File) {
      boxes.length = 0;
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
        controls.hidden = stage.hidden = false;
        await goPage(1);
        status.textContent = '';
      } catch {
        rawBytes = undefined;
        controls.hidden = stage.hidden = true;
        info.textContent = '';
        status.className = 'status bad';
        status.textContent = t('c.cannotReadPdf');
      }
    }

    /**
     * Permanently removes redacted content: any page with redaction boxes is flattened
     * to a clean rasterized canvas with opaque black boxes baked into pixels, discarding all
     * original text streams, annotations, and hidden objects from that page.
     */
    async function applyRedactions() {
      if (!rawBytes || !file || !pdfJsDoc || boxes.length === 0) return;
      applyBtn.disabled = true;
      progress.hidden = false;
      barFill.style.width = '0%';
      status.className = 'status';
      status.textContent = t('c.working');

      try {
        const srcDoc = await PDFDocument.load(rawBytes, { updateMetadata: false });
        const outDoc = await PDFDocument.create();
        const cv = document.createElement('canvas');

        for (let p = 1; p <= totalPages; p++) {
          barFill.style.width = `${Math.round((p / totalPages) * 100)}%`;
          status.textContent = t('t.pdfUnl.pageProgress', { cur: p, total: totalPages });
          const pageBoxes = boxes.filter((b) => b.page === p);

          if (pageBoxes.length === 0) {
            const [copied] = await outDoc.copyPages(srcDoc, [p - 1]);
            outDoc.addPage(copied);
          } else {
            const { width, height } = await renderPdfJsPage(pdfJsDoc, p, cv, 2);
            const ctx = cv.getContext('2d')!;
            ctx.fillStyle = '#000000';
            for (const b of pageBoxes) {
              ctx.fillRect(b.nx * width, b.ny * height, b.nw * width, b.nh * height);
            }
            const pngBlob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/png'));
            if (!pngBlob) throw new Error(t('c.cannotSaveImage'));
            const img = await outDoc.embedPng(await pngBlob.arrayBuffer());
            const origPage = srcDoc.getPage(p - 1);
            const newPage = outDoc.addPage([origPage.getWidth(), origPage.getHeight()]);
            newPage.drawImage(img, { x: 0, y: 0, width: newPage.getWidth(), height: newPage.getHeight() });
          }
        }

        // Scrub metadata cleanly
        outDoc.setTitle('');
        outDoc.setAuthor('');
        outDoc.setSubject('');
        outDoc.setKeywords([]);
        outDoc.setCreator('');
        outDoc.setProducer('');

        const out = await outDoc.save();
        download(toBlob(out, 'application/pdf'), `${baseName(file.name)}-redacted.pdf`);
        status.className = 'status ok';
        status.textContent = t('t.pdfRed.done', { size: formatBytes(out.length) });
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      } finally {
        applyBtn.disabled = boxes.length === 0;
      }
    }

    return () => { void pdfJsDoc?.destroy(); };
  },
};
