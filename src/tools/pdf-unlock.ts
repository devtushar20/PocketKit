import { PDFDocument } from 'pdf-lib';
import type { Tool } from '../types';
import { h, dropzone, formatBytes, download, toBlob, baseName } from '../ui';
import { openPdfJsDoc, renderPdfJsPage, tryLosslessRc4Decrypt } from '../pdf-tools-helper';
import { t } from '../i18n';

export const pdfUnlock: Tool = {
  id: 'pdf-unlock',
  name: 'Unlock PDF',
  description: 'Remove password protection from an encrypted PDF using the correct password.',
  category: 'PDF',
  keywords: ['unlock', 'decrypt', 'remove password', 'unprotect', 'pdf', 'password'],
  icon: '🔓',
  mount(root) {
    let rawBytes: Uint8Array | undefined;
    let file: File | undefined;
    let busy = false;

    const info = h('div', { class: 'muted' });
    const pwd = h('input', { class: 'field', type: 'password', placeholder: t('t.pdfUnl.pwdPh'), autocomplete: 'current-password' });
    const progress = h('div', { class: 'meter', hidden: true }, h('i', { style: 'width:0%' }));
    const barFill = progress.firstElementChild as HTMLElement;
    const btn = h('button', { class: 'btn primary', type: 'button', onClick: () => void unlock() }, t('t.pdfUnl.btn'));
    const status = h('div', { class: 'status', role: 'status' });

    const panel = h(
      'div',
      { class: 'panel', hidden: true },
      h('label', {}, t('t.pdfUnl.pwdLabel'), pwd),
      h('div', { class: 'row' }, btn),
    );

    pwd.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') void unlock();
    });

    const drop = dropzone({
      accept: '.pdf,application/pdf',
      multiple: false,
      title: t('t.pdfUnl.dropTitle'),
      onFiles: (files) => void load(files[0]),
    });

    root.append(drop, info, panel, progress, status);

    async function load(f: File) {
      status.className = 'status';
      status.textContent = t('c.reading');
      progress.hidden = true;
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        // Verify file has a valid PDF header first
        if (!new TextDecoder().decode(bytes.subarray(0, 1024)).includes('%PDF-')) {
          throw new Error('invalid');
        }
        try {
          const doc = await PDFDocument.load(bytes);
          rawBytes = undefined;
          panel.hidden = true;
          info.textContent = t('t.pdfRot.info', { name: f.name, pages: doc.getPageCount(), size: formatBytes(f.size) });
          status.className = 'status ok';
          status.textContent = t('t.pdfUnl.notEncrypted');
          return;
        } catch (err) {
          if (!String(err).toLowerCase().includes('encrypt')) throw err;
        }
        rawBytes = bytes;
        file = f;
        info.textContent = `${f.name} · ${formatBytes(f.size)}`;
        pwd.value = '';
        panel.hidden = false;
        status.textContent = '';
        pwd.focus();
      } catch {
        rawBytes = undefined;
        panel.hidden = true;
        info.textContent = '';
        status.className = 'status bad';
        status.textContent = t('c.cannotReadPdf');
      }
    }

    async function unlock() {
      if (!rawBytes || !file || busy) return;
      const password = pwd.value;
      if (!password) {
        status.className = 'status bad';
        status.textContent = t('t.pdfUnl.needPwd');
        return;
      }
      busy = true;
      btn.disabled = true;
      status.className = 'status';
      status.textContent = t('c.working');
      progress.hidden = false;
      barFill.style.width = '15%';

      try {
        // First validate password authoritatively via PDF.js
        const pdfDoc = await openPdfJsDoc(rawBytes, password);
        barFill.style.width = '40%';

        // Try lossless RC4 decryption first
        let outBytes = await tryLosslessRc4Decrypt(rawBytes, password);
        if (!outBytes) {
          // Fallback for AES-128 / AES-256: render verified unlocked pages into clean PDF
          const outDoc = await PDFDocument.create();
          const canvas = document.createElement('canvas');
          for (let p = 1; p <= pdfDoc.numPages; p++) {
            status.textContent = t('t.pdfUnl.pageProgress', { cur: p, total: pdfDoc.numPages });
            barFill.style.width = `${Math.round(40 + (p / pdfDoc.numPages) * 55)}%`;
            const { width, height } = await renderPdfJsPage(pdfDoc, p, canvas, 2);
            const jpgBlob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
            if (!jpgBlob) throw new Error(t('c.cannotSaveImage'));
            const jpgImg = await outDoc.embedJpg(await jpgBlob.arrayBuffer());
            const page = outDoc.addPage([width * 0.5, height * 0.5]);
            page.drawImage(jpgImg, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
          }
          outBytes = await outDoc.save();
        }
        await pdfDoc.destroy();
        barFill.style.width = '100%';
        download(toBlob(outBytes, 'application/pdf'), `${baseName(file.name)}-unlocked.pdf`);
        status.className = 'status ok';
        status.textContent = t('t.pdfUnl.done', { size: formatBytes(outBytes.length) });
      } catch (err) {
        const msg = String(err).toLowerCase();
        status.className = 'status bad';
        if (msg.includes('password')) status.textContent = t('t.pdfUnl.wrongPwd');
        else status.textContent = err instanceof Error ? err.message : t('c.failed');
      } finally {
        busy = false;
        btn.disabled = false;
      }
    }
  },
};
