import { PDFDocument } from 'pdf-lib';
import {
  AlreadyEncryptedError,
  PasswordEncodingError,
  encryptPDF,
} from '@pdfsmaller/pdf-encrypt-lite';
import type { Tool } from '../types';
import { h, dropzone, formatBytes, download, toBlob, baseName } from '../ui';
import { t } from '../i18n';

export const pdfProtect: Tool = {
  id: 'pdf-protect',
  name: 'Protect PDF',
  description: 'Encrypt a PDF with a password and optional print/copy permissions locally.',
  category: 'PDF',
  keywords: ['protect', 'encrypt', 'password', 'lock', 'pdf', 'security'],
  icon: '🔒',
  mount(root) {
    let rawBytes: Uint8Array | undefined;
    let file: File | undefined;
    let busy = false;

    const info = h('div', { class: 'muted' });
    const pwd = h('input', { class: 'field', type: 'password', placeholder: t('t.pdfProt.pwdPh'), autocomplete: 'new-password' });
    const pwd2 = h('input', { class: 'field', type: 'password', placeholder: t('t.pdfProt.confirmPh'), autocomplete: 'new-password' });
    const allowPrint = h('input', { type: 'checkbox', checked: true });
    const allowCopy = h('input', { type: 'checkbox', checked: true });
    const allowModify = h('input', { type: 'checkbox', checked: false });
    const btn = h('button', { class: 'btn primary', type: 'button', onClick: () => void run() }, t('t.pdfProt.btn'));
    const status = h('div', { class: 'status', role: 'status' });

    const panel = h(
      'div',
      { class: 'panel', hidden: true },
      h('div', { class: 'controls' },
        h('label', {}, t('t.pdfProt.pwdLabel'), pwd),
        h('label', {}, t('t.pdfProt.confirmLabel'), pwd2),
      ),
      h(
        'div',
        { class: 'checks', style: 'margin-top:.85rem' },
        h('label', {}, allowPrint, t('t.pdfProt.allowPrint')),
        h('label', {}, allowCopy, t('t.pdfProt.allowCopy')),
        h('label', {}, allowModify, t('t.pdfProt.allowModify')),
      ),
      h('div', { class: 'row' }, btn),
    );

    const drop = dropzone({
      accept: '.pdf,application/pdf',
      multiple: false,
      title: t('t.pdfProt.dropTitle'),
      hint: t('t.pdfProt.dropHint'),
      onFiles: (files) => void load(files[0]),
    });

    root.append(drop, info, panel, status);

    async function load(f: File) {
      status.className = 'status';
      status.textContent = t('c.reading');
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const doc = await PDFDocument.load(bytes);
        rawBytes = bytes;
        file = f;
        info.textContent = t('t.pdfRot.info', { name: f.name, pages: doc.getPageCount(), size: formatBytes(f.size) });
        panel.hidden = false;
        status.textContent = '';
      } catch (err) {
        rawBytes = undefined;
        panel.hidden = true;
        info.textContent = '';
        status.className = 'status bad';
        status.textContent = String(err).toLowerCase().includes('encrypt')
          ? t('t.pdfProt.already')
          : t('c.cannotReadPdf');
      }
    }

    async function run() {
      if (!rawBytes || !file || busy) return;
      const p1 = pwd.value;
      if (!p1) {
        status.className = 'status bad';
        status.textContent = t('t.pdfProt.enterPwd');
        return;
      }
      if (p1 !== pwd2.value) {
        status.className = 'status bad';
        status.textContent = t('t.pdfProt.mismatch');
        return;
      }
      busy = true;
      btn.disabled = true;
      status.className = 'status';
      status.textContent = t('c.working');
      try {
        const encrypted = await encryptPDF(rawBytes, p1, {
          ownerPassword: p1,
          allowPrinting: allowPrint.checked,
          allowCopying: allowCopy.checked,
          allowExtraction: allowCopy.checked,
          allowModifying: allowModify.checked,
          allowAnnotating: allowModify.checked,
          allowAssembly: allowModify.checked,
          allowFillingForms: true,
          allowHighQualityPrint: allowPrint.checked,
        });
        download(toBlob(encrypted, 'application/pdf'), `${baseName(file.name)}-protected.pdf`);
        status.className = 'status ok';
        status.textContent = t('t.pdfProt.done', { size: formatBytes(encrypted.length) });
      } catch (err) {
        status.className = 'status bad';
        if (err instanceof AlreadyEncryptedError) status.textContent = t('t.pdfProt.already');
        else if (err instanceof PasswordEncodingError) status.textContent = t('t.pdfProt.badChars');
        else status.textContent = err instanceof Error ? err.message : t('c.failed');
      } finally {
        busy = false;
        btn.disabled = false;
      }
    }
  },
};
