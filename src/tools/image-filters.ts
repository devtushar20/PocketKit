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

export const imageFilters: Tool = {
  id: 'image-filters',
  name: 'Image Filters & Effects',
  description: 'Adjust brightness, contrast, saturation, blur, grayscale, sepia, and vignette live.',
  category: 'Images',
  keywords: ['image', 'filter', 'effects', 'brightness', 'contrast', 'saturation', 'grayscale', 'sepia', 'blur', 'vignette'],
  icon: '🎨',
  mount(root) {
    let bmp: ImageBitmap | null = null;
    let fileName = 'image.png';
    let timer = 0;

    const state = {
      brightness: 100,
      contrast: 100,
      saturate: 100,
      grayscale: 0,
      sepia: 0,
      invert: 0,
      hue: 0,
      blur: 0,
      vignette: 0,
    };

    const preview = h('canvas', { style: 'max-width:100%;max-height:52vh;border-radius:8px;display:block;margin:0 auto' });
    const stage = h('div', { class: 'panel checker', hidden: true }, preview);
    const meta = h('div', { class: 'muted' });
    const fmtSel = h('select', {},
      h('option', { value: 'image/png' }, 'PNG'),
      h('option', { value: 'image/jpeg' }, 'JPEG'),
      h('option', { value: 'image/webp' }, 'WebP'),
    );
    const dlBtn = h('button', { class: 'btn primary', disabled: true, onClick: onDownload }, t('c.download'));
    const resetBtn = h('button', { class: 'btn ghost', disabled: true, onClick: onReset }, t('c.reset'));
    const controlsWrap = h('div', { class: 'panel controls', hidden: true });
    const status = h('div', { class: 'status', role: 'status' });

    const sliders: { key: keyof typeof state; label: string; min: number; max: number; unit: string; def: number }[] = [
      { key: 'brightness', label: t('t.imgFilt.brightness'), min: 20, max: 200, unit: '%', def: 100 },
      { key: 'contrast', label: t('t.imgFilt.contrast'), min: 20, max: 200, unit: '%', def: 100 },
      { key: 'saturate', label: t('t.imgFilt.saturate'), min: 0, max: 250, unit: '%', def: 100 },
      { key: 'hue', label: t('t.imgFilt.hue'), min: 0, max: 360, unit: '°', def: 0 },
      { key: 'blur', label: t('t.imgFilt.blur'), min: 0, max: 20, unit: 'px', def: 0 },
      { key: 'grayscale', label: t('t.imgFilt.grayscale'), min: 0, max: 100, unit: '%', def: 0 },
      { key: 'sepia', label: t('t.imgFilt.sepia'), min: 0, max: 100, unit: '%', def: 0 },
      { key: 'invert', label: t('t.imgFilt.invert'), min: 0, max: 100, unit: '%', def: 0 },
      { key: 'vignette', label: t('t.imgFilt.vignette'), min: 0, max: 100, unit: '%', def: 0 },
    ];

    const rangeRefs = new Map<keyof typeof state, { input: HTMLInputElement; valEl: HTMLElement; def: number; unit: string }>();
    for (const s of sliders) {
      const valEl = h('span', { class: 'val' }, `${s.def}${s.unit}`);
      const input = h('input', {
        type: 'range',
        min: String(s.min),
        max: String(s.max),
        value: String(s.def),
        onInput: () => {
          state[s.key] = Number(input.value);
          valEl.textContent = `${state[s.key]}${s.unit}`;
          window.clearTimeout(timer);
          timer = window.setTimeout(render, 20);
        },
      });
      rangeRefs.set(s.key, { input, valEl, def: s.def, unit: s.unit });
      controlsWrap.append(h('label', {}, h('span', {}, s.label + ' ', valEl), input));
    }

    const actions = h('div', { class: 'row', hidden: true }, h('label', {}, t('c.format'), fmtSel), meta, h('span', { class: 'spacer' }), resetBtn, dlBtn);

    root.append(
      dropzone({
        accept: 'image/*',
        multiple: false,
        title: t('t.imgFilt.dropTitle'),
        onFiles: (files) => void loadFile(files[0]),
      }),
      controlsWrap,
      stage,
      actions,
      status,
    );

    async function loadFile(f: File) {
      try {
        status.textContent = t('c.working');
        status.className = 'status';
        bmp?.close();
        bmp = await decodeImg(f);
        fileName = f.name;
        controlsWrap.hidden = false;
        stage.hidden = false;
        actions.hidden = false;
        dlBtn.disabled = false;
        resetBtn.disabled = false;
        status.textContent = '';
        render();
      } catch {
        status.className = 'status bad';
        status.textContent = t('c.cannotReadImage');
      }
    }

    function drawToCanvas(canvas: HTMLCanvasElement, targetW: number, targetH: number) {
      if (!bmp) return;
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, targetW, targetH);
      const scaleBlur = (state.blur * targetW) / bmp.width;
      ctx.filter = [
        `brightness(${state.brightness}%)`,
        `contrast(${state.contrast}%)`,
        `saturate(${state.saturate}%)`,
        `grayscale(${state.grayscale}%)`,
        `sepia(${state.sepia}%)`,
        `invert(${state.invert}%)`,
        `hue-rotate(${state.hue}deg)`,
        state.blur > 0 ? `blur(${scaleBlur.toFixed(2)}px)` : '',
      ].filter(Boolean).join(' ');
      ctx.drawImage(bmp, 0, 0, targetW, targetH);
      ctx.filter = 'none';
      if (state.vignette > 0) {
        const cx = targetW / 2;
        const cy = targetH / 2;
        const rInner = Math.min(targetW, targetH) * 0.25;
        const rOuter = Math.hypot(cx, cy);
        const grad = ctx.createRadialGradient(cx, cy, rInner, cx, cy, rOuter);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(0,0,0,${(state.vignette / 100) * 0.85})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, targetW, targetH);
      }
    }

    function render() {
      if (!bmp) return;
      const maxDim = 900;
      const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
      drawToCanvas(preview, Math.max(1, Math.round(bmp.width * scale)), Math.max(1, Math.round(bmp.height * scale)));
      meta.textContent = `${bmp.width}×${bmp.height}`;
    }

    function onReset() {
      for (const [k, ref] of rangeRefs) {
        state[k] = ref.def;
        ref.input.value = String(ref.def);
        ref.valEl.textContent = `${ref.def}${ref.unit}`;
      }
      render();
    }

    function onDownload() {
      if (!bmp) return;
      const out = document.createElement('canvas');
      drawToCanvas(out, bmp.width, bmp.height);
      const mime = fmtSel.value;
      const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
      out.toBlob((blob) => {
        if (!blob) {
          status.className = 'status bad';
          status.textContent = t('c.cannotSaveImage');
          return;
        }
        status.className = 'status ok';
        status.textContent = `${t('c.done')} · ${formatBytes(blob.size)}`;
        download(blob, `${baseName(fileName)}-filtered.${ext}`);
      }, mime, 0.92);
    }

    return () => {
      window.clearTimeout(timer);
      bmp?.close();
    };
  },
};
