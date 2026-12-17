import type { Tool } from '../types';
import { h, copyText, download, dropzone, formatBytes, baseName } from '../ui';
import { extractPageTextAndBoxes, openPdfJsDoc } from '../pdf-tools-helper';
import { t, formatNumber } from '../i18n';

export const pdfToText: Tool = {
  id: 'pdf-to-text',
  name: 'PDF to Text',
  description: 'Extract selectable text from PDF documents and copy or download as TXT.',
  category: 'PDF',
  keywords: ['pdf to text', 'extract text', 'txt', 'copy text', 'ocr', 'pdf'],
  icon: '📄',
  mount(root) {
    let rawBytes: Uint8Array | undefined;
    let file: File | undefined;

    const info = h('div', { class: 'muted' });
    const progress = h('div', { class: 'meter', hidden: true }, h('i', { style: 'width:0%' }));
    const barFill = progress.firstElementChild as HTMLElement;
    const pwdInp = h('input', { class: 'field', type: 'password', placeholder: t('t.pdfUnl.pwdPh') });
    const pwdRow = h(
      'div',
      { class: 'row', hidden: true },
      pwdInp,
      h('button', { class: 'btn primary', type: 'button', onClick: () => void run(pwdInp.value) }, t('t.pdfTxt.retry')),
    );
    const out = h('textarea', { class: 'code', style: 'min-height:36vh', readonly: true, placeholder: t('c.result') });
    const status = h('div', { class: 'status', role: 'status' });

    const actions = h(
      'div',
      { class: 'row', hidden: true },
      h('button', { class: 'btn primary', type: 'button', onClick: () => void copyText(out.value, status) }, t('c.copyAll')),
      h('button', { class: 'btn secondary', type: 'button', onClick: () => out.value && file && download(new Blob([out.value], { type: 'text/plain;charset=utf-8' }), `${baseName(file.name)}.txt`) }, t('t.pdfTxt.dlTxt')),
    );

    const drop = dropzone({
      accept: '.pdf,application/pdf',
      multiple: false,
      title: t('t.pdfTxt.dropTitle'),
      onFiles: (files) => {
        file = files[0];
        pwdInp.value = '';
        pwdRow.hidden = true;
        void files[0].arrayBuffer().then((buf) => {
          rawBytes = new Uint8Array(buf);
          void run();
        });
      },
    });

    root.append(drop, info, progress, pwdRow, out, actions, status);

    async function run(password?: string) {
      if (!rawBytes || !file) return;
      out.value = '';
      actions.hidden = true;
      progress.hidden = false;
      barFill.style.width = '10%';
      status.className = 'status';
      status.textContent = t('c.reading');

      try {
        const pdfDoc = await openPdfJsDoc(rawBytes, password);
        pwdRow.hidden = true;
        const pageTexts: string[] = [];
        for (let p = 1; p <= pdfDoc.numPages; p++) {
          barFill.style.width = `${Math.round((p / pdfDoc.numPages) * 100)}%`;
          status.textContent = t('t.pdfUnl.pageProgress', { cur: p, total: pdfDoc.numPages });
          const { text } = await extractPageTextAndBoxes(pdfDoc, p);
          pageTexts.push(`--- Page ${p} ---\n${text}`);
        }
        const totalPages = pdfDoc.numPages;
        await pdfDoc.destroy();
        const combined = pageTexts.join('\n\n').trim();
        out.value = combined;
        actions.hidden = false;
        const charCount = combined.replace(/--- Page \d+ ---/g, '').trim().length;
        info.textContent = t('t.pdfRot.info', { name: file.name, pages: totalPages, size: formatBytes(file.size) });
        status.className = charCount === 0 ? 'status' : 'status ok';
        status.textContent = charCount === 0
          ? t('t.pdfTxt.noText')
          : t('t.pdfTxt.done', { chars: formatNumber(charCount), pages: formatNumber(totalPages) });
      } catch (err) {
        const msg = String(err).toLowerCase();
        progress.hidden = true;
        status.className = 'status bad';
        if (msg.includes('password')) {
          pwdRow.hidden = false;
          status.textContent = password ? t('t.pdfUnl.wrongPwd') : t('t.pdfTxt.needPwd');
        } else {
          status.textContent = t('c.cannotReadPdf');
        }
      }
    }
  },
};
