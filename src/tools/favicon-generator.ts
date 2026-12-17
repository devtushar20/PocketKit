import type { Tool } from '../types';
import { h, clear, copyText, download, dropzone } from '../ui';
import { makeZip } from '../zip';
import { t } from '../i18n';

const SIZES = [16, 32, 48, 180, 512];
const ICO_SIZES = [16, 32, 48];

function drawRounded(ctx: CanvasRenderingContext2D, w: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(0, 0, w, w, r);
  ctx.closePath();
}

function renderIconCanvas(opts: {
  size: number;
  img: ImageBitmap | null;
  text: string;
  bg: string;
  fg: string;
  radiusPct: number;
}): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = opts.size;
  c.height = opts.size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const rad = (opts.size * opts.radiusPct) / 200;
  ctx.save();
  drawRounded(ctx, opts.size, rad);
  ctx.clip();
  ctx.fillStyle = opts.bg;
  ctx.fillRect(0, 0, opts.size, opts.size);

  if (opts.img) {
    const scale = Math.max(opts.size / opts.img.width, opts.size / opts.img.height);
    const dw = opts.img.width * scale;
    const dh = opts.img.height * scale;
    ctx.drawImage(opts.img, (opts.size - dw) / 2, (opts.size - dh) / 2, dw, dh);
  } else {
    const label = (opts.text.trim() || 'PK').slice(0, 3);
    const fontScale = label.length === 1 ? 0.56 : label.length === 2 ? 0.44 : 0.32;
    ctx.fillStyle = opts.fg;
    ctx.font = `900 ${Math.round(opts.size * fontScale)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, opts.size / 2, opts.size * 0.53);
  }
  ctx.restore();
  return c;
}

function buildIco(frames: { size: number; png: Uint8Array }[]): Blob {
  const count = frames.length;
  const headerSize = 6 + count * 16;
  const totalSize = headerSize + frames.reduce((s, f) => s + f.png.length, 0);
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // ICO type
  view.setUint16(4, count, true);

  let offset = headerSize;
  frames.forEach((f, idx) => {
    const e = 6 + idx * 16;
    out[e] = f.size >= 256 ? 0 : f.size;
    out[e + 1] = f.size >= 256 ? 0 : f.size;
    out[e + 2] = 0;
    out[e + 3] = 0;
    view.setUint16(e + 4, 1, true);
    view.setUint16(e + 6, 32, true);
    view.setUint32(e + 8, f.png.length, true);
    view.setUint32(e + 12, offset, true);
    out.set(f.png, offset);
    offset += f.png.length;
  });

  return new Blob([out], { type: 'image/x-icon' });
}

async function canvasToBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) throw new Error(t('c.cannotSaveImage'));
  return new Uint8Array(await blob.arrayBuffer());
}

export const faviconGenerator: Tool = {
  id: 'favicon-generator',
  name: 'Favicon Generator',
  description: 'Create crisp favicon.ico and PNG app icons from an image or text monogram.',
  category: 'Images',
  keywords: ['favicon', 'ico', 'icon', 'logo', 'apple touch icon', 'png', 'pwa', 'site icon'],
  icon: '🎯',
  mount(root) {
    let sourceImg: ImageBitmap | null = null;
    const textInp = h('input', { class: 'field', type: 'text', value: 'PK', maxlength: '3', onInput: update });
    const bgInp = h('input', { class: 'field', type: 'color', value: '#2d4bff', onInput: update });
    const fgInp = h('input', { class: 'field', type: 'color', value: '#ffffff', onInput: update });
    const radInp = h('input', { type: 'range', min: '0', max: '100', value: '24', onInput: update });
    const previews = h('div', { class: 'fav-previews' });
    const status = h('div', { class: 'status', role: 'status' });
    const clearImgBtn = h('button', {
      class: 'btn ghost small',
      type: 'button',
      hidden: true,
      onClick: () => {
        sourceImg?.close();
        sourceImg = null;
        clearImgBtn.hidden = true;
        update();
      },
    }, t('c.clear'));

    const drop = dropzone({
      accept: 'image/*',
      multiple: false,
      title: t('t.fav.dropTitle'),
      hint: t('t.fav.dropHint'),
      onFiles: async (files) => {
        try {
          sourceImg?.close();
          sourceImg = await createImageBitmap(files[0]);
          clearImgBtn.hidden = false;
          status.textContent = '';
          update();
        } catch {
          status.className = 'status bad';
          status.textContent = t('c.cannotReadImage');
        }
      },
    });

    const htmlSnippet = `<link rel="icon" href="/favicon.ico" sizes="any">\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">\n<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">`;

    async function exportIco() {
      const frames = await Promise.all(
        ICO_SIZES.map(async (size) => ({
          size,
          png: await canvasToBytes(renderIconCanvas({
            size,
            img: sourceImg,
            text: textInp.value,
            bg: bgInp.value,
            fg: fgInp.value,
            radiusPct: Number(radInp.value),
          })),
        })),
      );
      download(buildIco(frames), 'favicon.ico');
      status.className = 'status ok';
      status.textContent = t('t.fav.exportedIco');
    }

    async function exportZip() {
      const entries = await Promise.all(
        SIZES.map(async (size) => ({
          name: size === 180 ? 'apple-touch-icon.png' : `favicon-${size}x${size}.png`,
          data: await canvasToBytes(renderIconCanvas({
            size,
            img: sourceImg,
            text: textInp.value,
            bg: bgInp.value,
            fg: fgInp.value,
            radiusPct: Number(radInp.value),
          })),
        })),
      );
      const icoBlob = buildIco(entries.filter((_e, i) => ICO_SIZES.includes(SIZES[i])).map((e, i) => ({ size: ICO_SIZES[i], png: e.data })));
      entries.unshift({ name: 'favicon.ico', data: new Uint8Array(await icoBlob.arrayBuffer()) });
      download(makeZip(entries), 'favicons.zip');
      status.className = 'status ok';
      status.textContent = t('t.fav.exportedZip');
    }

    function update() {
      clear(previews);
      [16, 32, 48, 96].forEach((showSize) => {
        const c = renderIconCanvas({
          size: showSize,
          img: sourceImg,
          text: textInp.value,
          bg: bgInp.value,
          fg: fgInp.value,
          radiusPct: Number(radInp.value),
        });
        const imgEl = h('img', { width: String(showSize), height: String(showSize), alt: `${showSize}x${showSize}` });
        imgEl.src = c.toDataURL('image/png');
        previews.append(h('div', { class: 'fav-card' }, imgEl, h('span', {}, `${showSize}×${showSize}`)));
      });
    }

    root.append(
      drop,
      h(
        'div',
        { class: 'panel controls' },
        h('label', {}, t('t.fav.text'), textInp),
        h('label', {}, t('t.fav.bg'), bgInp),
        h('label', {}, t('t.fav.fg'), fgInp),
        h('label', {}, t('t.fav.radius'), radInp),
      ),
      previews,
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', onClick: () => void exportIco() }, t('t.fav.dlIco')),
        h('button', { class: 'btn', type: 'button', onClick: () => void exportZip() }, t('c.downloadAllZip')),
        h('button', { class: 'btn secondary', type: 'button', onClick: () => void copyText(htmlSnippet, status) }, t('t.fav.copyHtml')),
        clearImgBtn,
      ),
      status,
    );
    update();
  },
};
