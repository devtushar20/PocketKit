import type { Tool } from '../types';
import { h, dropzone, formatBytes, copyText, download, baseName } from '../ui';
import { t } from '../i18n';

export const imageToBase64: Tool = {
  id: 'image-to-base64',
  name: 'Image to Base64',
  description: 'Convert any image to Data URI, raw Base64, CSS background, or HTML img markup.',
  category: 'Images',
  keywords: ['image', 'base64', 'data uri', 'encode', 'css', 'html', 'svg', 'png'],
  icon: '🧾',
  mount(root) {
    let dataUrl = '';
    let srcName = 'image';
    const modeSel = h('select', { onChange: updateOutput },
      h('option', { value: 'dataurl' }, t('t.imgB64.modeDataUrl')),
      h('option', { value: 'raw' }, t('t.imgB64.modeRaw')),
      h('option', { value: 'img' }, 'HTML <img>'),
      h('option', { value: 'css' }, 'CSS url(...)'),
    );
    const imgPreview = h('img', { style: 'max-width:160px;max-height:110px;border-radius:6px;display:block' });
    const metaEl = h('div', { class: 'muted' });
    const previewCard = h('div', { class: 'panel row', hidden: true }, imgPreview, metaEl);
    const out = h('textarea', { class: 'code', style: 'min-height:24vh', readonly: true, placeholder: t('c.result') });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      dropzone({
        accept: 'image/*',
        multiple: false,
        title: t('t.imgB64.dropTitle'),
        onFiles: (files) => onFile(files[0]),
      }),
      h('div', { class: 'panel controls' }, h('label', {}, t('c.format'), modeSel)),
      previewCard,
      out,
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
        h('button', { class: 'btn ghost', onClick: () => out.value && download(new Blob([out.value], { type: 'text/plain' }), `${baseName(srcName)}-base64.txt`) }, t('c.download')),
      ),
      status,
    );

    function onFile(f: File) {
      srcName = f.name;
      const reader = new FileReader();
      reader.onload = () => {
        dataUrl = String(reader.result ?? '');
        imgPreview.src = dataUrl;
        metaEl.textContent = `${f.name} · ${formatBytes(f.size)}`;
        previewCard.hidden = false;
        status.className = 'status ok';
        status.textContent = `${t('c.done')} · ${formatBytes(dataUrl.length)}`;
        updateOutput();
      };
      reader.onerror = () => {
        status.className = 'status bad';
        status.textContent = t('c.cannotReadImage');
      };
      reader.readAsDataURL(f);
    }

    function updateOutput() {
      if (!dataUrl) { out.value = ''; return; }
      const raw = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      if (modeSel.value === 'raw') out.value = raw;
      else if (modeSel.value === 'img') out.value = `<img src="${dataUrl}" alt="${srcName.replace(/"/g, '&quot;')}" />`;
      else if (modeSel.value === 'css') out.value = `background-image: url('${dataUrl}');`;
      else out.value = dataUrl;
    }
  },
};

export const base64ToImage: Tool = {
  id: 'base64-to-image',
  name: 'Base64 to Image',
  description: 'Decode a Base64 string or Data URI into a live image preview and export PNG, JPEG, or WebP.',
  category: 'Images',
  keywords: ['base64', 'image', 'decode', 'data uri', 'png', 'jpg', 'preview'],
  icon: '🖼️',
  mount(root) {
    const inp = h('textarea', { class: 'code', style: 'min-height:18vh', spellcheck: 'false', placeholder: t('t.b64Img.ph'), onInput: decode });
    const imgEl = h('img', { style: 'max-width:100%;max-height:46vh;display:block;margin:0 auto' });
    const box = h('div', { class: 'panel checker', hidden: true }, imgEl);
    const meta = h('div', { class: 'muted' });
    const fmtSel = h('select', {},
      h('option', { value: 'original' }, t('t.imgs.same')),
      h('option', { value: 'image/png' }, 'PNG'),
      h('option', { value: 'image/jpeg' }, 'JPEG'),
      h('option', { value: 'image/webp' }, 'WebP'),
    );
    const dlBtn = h('button', { class: 'btn primary', disabled: true, onClick: onDownload }, t('c.download'));
    const clearBtn = h('button', { class: 'btn ghost', onClick: () => { inp.value = ''; currentSrc = ''; box.hidden = true; dlBtn.disabled = true; meta.textContent = ''; status.textContent = ''; } }, t('c.clear'));
    const status = h('div', { class: 'status', role: 'status' });
    let currentSrc = '';
    let detectedExt = 'png';

    root.append(
      inp,
      h('div', { class: 'row', style: 'margin-top:.6rem' }, h('label', {}, t('c.format'), fmtSel), meta, h('span', { class: 'spacer' }), clearBtn, dlBtn),
      box,
      status,
    );

    function detectMime(b64Clean: string): string {
      if (b64Clean.startsWith('/9j/')) return 'image/jpeg';
      if (b64Clean.startsWith('iVBOR')) return 'image/png';
      if (b64Clean.startsWith('R0lGOD')) return 'image/gif';
      if (b64Clean.startsWith('UklGR')) return 'image/webp';
      if (b64Clean.startsWith('PHN2Zy')) return 'image/svg+xml';
      return 'image/png';
    }

    function decode() {
      const raw = inp.value.trim();
      if (!raw) {
        currentSrc = '';
        box.hidden = true;
        dlBtn.disabled = true;
        meta.textContent = '';
        status.textContent = '';
        return;
      }
      let uri = raw;
      if (!/^data:image\//i.test(raw)) {
        const cleaned = raw.replace(/\s+/g, '');
        if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
          box.hidden = true;
          dlBtn.disabled = true;
          status.className = 'status bad';
          status.textContent = t('t.b64Img.invalid');
          return;
        }
        const mime = detectMime(cleaned);
        uri = `data:${mime};base64,${cleaned}`;
      }
      const mimeMatch = uri.match(/^data:(image\/[a-z0-9.+-]+);/i);
      const mime = mimeMatch ? mimeMatch[1] : 'image/png';
      detectedExt = mime.includes('jpeg') ? 'jpg' : mime.includes('webp') ? 'webp' : mime.includes('gif') ? 'gif' : mime.includes('svg') ? 'svg' : 'png';

      imgEl.onload = () => {
        currentSrc = uri;
        box.hidden = false;
        dlBtn.disabled = false;
        meta.textContent = `${imgEl.naturalWidth}×${imgEl.naturalHeight} · ${detectedExt.toUpperCase()}`;
        status.className = 'status ok';
        status.textContent = t('c.done');
      };
      imgEl.onerror = () => {
        currentSrc = '';
        box.hidden = true;
        dlBtn.disabled = true;
        status.className = 'status bad';
        status.textContent = t('c.cannotReadImage');
      };
      imgEl.src = uri;
    }

    async function onDownload() {
      if (!currentSrc) return;
      if (fmtSel.value === 'original') {
        const comma = currentSrc.indexOf(',');
        const header = currentSrc.slice(0, comma);
        const mime = header.match(/data:([^;]+)/i)?.[1] ?? 'image/png';
        const bin = atob(currentSrc.slice(comma + 1));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        download(new Blob([bytes], { type: mime }), `decoded-image.${detectedExt}`);
        return;
      }
      const c = document.createElement('canvas');
      c.width = Math.max(1, imgEl.naturalWidth);
      c.height = Math.max(1, imgEl.naturalHeight);
      const ctx = c.getContext('2d');
      if (!ctx) return;
      if (fmtSel.value === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
      ctx.drawImage(imgEl, 0, 0);
      const mime = fmtSel.value;
      const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
      c.toBlob((b) => { if (b) download(b, `decoded-image.${ext}`); }, mime, 0.92);
    }
  },
};
