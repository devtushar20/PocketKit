import type { Tool } from '../types';
import { h, dropzone, formatBytes, download, baseName } from '../ui';
import { t } from '../i18n';

async function decodeImg(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await createImageBitmap(img);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export const imageWatermark: Tool = {
  id: 'image-watermark',
  name: 'Image Watermark',
  description: 'Stamp custom text or tiled watermarks onto photos locally with opacity & angle controls.',
  category: 'Images',
  keywords: ['image', 'watermark', 'stamp', 'copyright', 'brand', 'text', 'tile', 'photo'],
  icon: '🏷️',
  mount(root) {
    let bmp: ImageBitmap | null = null;
    let fileName = 'photo.png';

    const preview = h('canvas', { style: 'max-width:100%;max-height:52vh;border-radius:8px;display:block;margin:0 auto' });
    const stage = h('div', { class: 'panel checker', hidden: true }, preview);
    const status = h('div', { class: 'status', role: 'status' });

    const textIn = h('input', { type: 'text', class: 'field', value: '© PocketKit', onInput: render });
    const posSel = h('select', { onChange: render },
      h('option', { value: 'br' }, t('t.imgWm.bottomRight')),
      h('option', { value: 'center' }, t('t.imgWm.center')),
      h('option', { value: 'tl' }, t('t.imgWm.topLeft')),
      h('option', { value: 'tile' }, t('t.imgWm.tiled')),
    );
    const colorIn = h('input', { type: 'color', value: '#ffffff', onInput: render });
    const opVal = h('span', { class: 'val' }, '55%');
    const opIn = h('input', { type: 'range', min: '10', max: '100', value: '55', onInput: () => { opVal.textContent = `${opIn.value}%`; render(); } });
    const sizeVal = h('span', { class: 'val' }, '5%');
    const sizeIn = h('input', { type: 'range', min: '2', max: '14', value: '5', onInput: () => { sizeVal.textContent = `${sizeIn.value}%`; render(); } });
    const rotVal = h('span', { class: 'val' }, '-24°');
    const rotIn = h('input', { type: 'range', min: '-45', max: '45', value: '-24', onInput: () => { rotVal.textContent = `${rotIn.value}°`; render(); } });
    const fmtSel = h('select', {},
      h('option', { value: 'image/png' }, 'PNG'),
      h('option', { value: 'image/jpeg' }, 'JPEG'),
      h('option', { value: 'image/webp' }, 'WebP'),
    );
    const dlBtn = h('button', { class: 'btn primary', disabled: true, onClick: onDownload }, t('c.download'));

    const controls = h('div', { class: 'panel controls', hidden: true },
      h('label', {}, t('t.imgWm.textLabel'), textIn),
      h('label', {}, t('t.imgWm.position'), posSel),
      h('label', {}, t('t.imgWm.color'), colorIn),
      h('label', {}, h('span', {}, t('t.imgWm.opacity'), ' ', opVal), opIn),
      h('label', {}, h('span', {}, t('t.imgWm.size'), ' ', sizeVal), sizeIn),
      h('label', {}, h('span', {}, t('t.imgWm.angle'), ' ', rotVal), rotIn),
    );
    const row = h('div', { class: 'row', hidden: true }, h('label', {}, t('c.format'), fmtSel), h('span', { class: 'spacer' }), dlBtn);

    root.append(
      dropzone({
        accept: 'image/*',
        multiple: false,
        title: t('t.imgWm.dropTitle'),
        onFiles: (files) => void loadFile(files[0]),
      }),
      controls,
      stage,
      row,
      status,
    );

    async function loadFile(f: File) {
      try {
        bmp?.close();
        bmp = await decodeImg(f);
        fileName = f.name;
        controls.hidden = false;
        stage.hidden = false;
        row.hidden = false;
        dlBtn.disabled = false;
        status.textContent = '';
        render();
      } catch {
        status.className = 'status bad';
        status.textContent = t('c.cannotReadImage');
      }
    }

    function paintToCanvas(c: HTMLCanvasElement, w: number, hPx: number) {
      if (!bmp) return;
      c.width = w;
      c.height = hPx;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(bmp, 0, 0, w, hPx);

      const label = textIn.value.trim();
      if (!label) return;
      const fontSize = Math.max(12, Math.round((Math.min(w, hPx) * Number(sizeIn.value)) / 100));
      ctx.save();
      ctx.globalAlpha = Number(opIn.value) / 100;
      ctx.fillStyle = colorIn.value;
      ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = Math.max(2, fontSize * 0.12);

      const pos = posSel.value;
      const rad = (Number(rotIn.value) * Math.PI) / 180;
      if (pos === 'tile') {
        const metrics = ctx.measureText(label);
        const stepX = Math.max(120, metrics.width + fontSize * 2.5);
        const stepY = Math.max(80, fontSize * 4);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let y = -hPx * 0.3; y < hPx * 1.4; y += stepY) {
          for (let x = -w * 0.3; x < w * 1.4; x += stepX) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rad);
            ctx.fillText(label, 0, 0);
            ctx.restore();
          }
        }
      } else if (pos === 'center') {
        ctx.translate(w / 2, hPx / 2);
        ctx.rotate(rad);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 0, 0);
      } else if (pos === 'tl') {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(label, fontSize * 0.8, fontSize * 0.8);
      } else {
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(label, w - fontSize * 0.8, hPx - fontSize * 0.8);
      }
      ctx.restore();
    }

    function render() {
      if (!bmp) return;
      const scale = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
      paintToCanvas(preview, Math.max(1, Math.round(bmp.width * scale)), Math.max(1, Math.round(bmp.height * scale)));
    }

    function onDownload() {
      if (!bmp) return;
      const out = document.createElement('canvas');
      paintToCanvas(out, bmp.width, bmp.height);
      const mime = fmtSel.value;
      const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
      out.toBlob((blob) => {
        if (!blob) return;
        status.className = 'status ok';
        status.textContent = `${t('c.done')} · ${formatBytes(blob.size)}`;
        download(blob, `${baseName(fileName)}-watermarked.${ext}`);
      }, mime, 0.92);
    }

    return () => bmp?.close();
  },
};
