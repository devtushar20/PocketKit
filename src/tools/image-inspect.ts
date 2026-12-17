import type { Tool } from '../types';
import { h, clear, dropzone, download, copyText, baseName } from '../ui';
import { t, formatNumber } from '../i18n';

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

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let hVal = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) hVal = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) hVal = (b - r) / d + 2;
    else hVal = (r - g) / d + 4;
    hVal /= 6;
  }
  return [Math.round(hVal * 360), Math.round(s * 100), Math.round(l * 100)];
}

function rgbToCmyk(r: number, g: number, b: number): [number, number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const k = 1 - Math.max(rn, gn, bn);
  if (k >= 1) return [0, 0, 0, 100];
  return [
    Math.round(((1 - rn - k) / (1 - k)) * 100),
    Math.round(((1 - gn - k) / (1 - k)) * 100),
    Math.round(((1 - bn - k) / (1 - k)) * 100),
    Math.round(k * 100),
  ];
}

export const imageColorPicker: Tool = {
  id: 'image-color-picker',
  name: 'Image Color Picker',
  description: 'Click any pixel on an image with live zoom coordinates to sample HEX, RGB, HSL, and CMYK colors.',
  category: 'Images',
  keywords: ['color picker', 'eyedropper', 'pixel', 'hex', 'rgb', 'hsl', 'cmyk', 'sample'],
  icon: '💉',
  mount(root) {
    let bmp: ImageBitmap | null = null;
    const picked: string[] = [];

    const mainCanvas = h('canvas', { style: 'max-width:100%;max-height:50vh;display:block;margin:0 auto;cursor:crosshair' });
    const stage = h('div', { class: 'panel checker', hidden: true }, mainCanvas);
    const swatchBox = h('div', { style: 'width:40px;height:40px;border-radius:8px;border:2px solid var(--ink);flex-shrink:0' });
    const readHex = h('strong', {}, '#000000');
    const readMeta = h('div', { class: 'muted' }, t('t.picker.hoverHint'));
    const readout = h('div', { class: 'panel row', hidden: true }, swatchBox, h('div', {}, readHex, readMeta));
    const savedList = h('div', { class: 'results' });
    const status = h('div', { class: 'status', role: 'status' });

    const nativeAvailable = typeof (window as unknown as { EyeDropper?: unknown }).EyeDropper === 'function';
    const nativeBtn = nativeAvailable
      ? h('button', { class: 'btn', onClick: () => void pickNative() }, t('t.picker.screenDropper'))
      : null;

    root.append(
      dropzone({
        accept: 'image/*',
        multiple: false,
        title: t('t.picker.dropTitle'),
        onFiles: (files) => void loadFile(files[0]),
      }),
      ...(nativeBtn ? [h('div', { class: 'row' }, nativeBtn)] : []),
      readout,
      stage,
      savedList,
      status,
    );

    async function pickNative() {
      try {
        const ED = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
        const res = await new ED().open();
        addPicked(res.sRGBHex);
      } catch { /* cancelled */ }
    }

    async function loadFile(f: File) {
      try {
        bmp?.close();
        bmp = await decodeImg(f);
        mainCanvas.width = bmp.width;
        mainCanvas.height = bmp.height;
        const ctx = mainCanvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(bmp, 0, 0);
        stage.hidden = false;
        readout.hidden = false;
        status.textContent = `${f.name} · ${bmp.width}×${bmp.height}`;
        status.className = 'status';
      } catch {
        status.className = 'status bad';
        status.textContent = t('c.cannotReadImage');
      }
    }

    function readPixelAt(ev: MouseEvent) {
      const ctx = mainCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      const rect = mainCanvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(mainCanvas.width - 1, Math.floor(((ev.clientX - rect.left) / rect.width) * mainCanvas.width)));
      const y = Math.max(0, Math.min(mainCanvas.height - 1, Math.floor(((ev.clientY - rect.top) / rect.height) * mainCanvas.height)));
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
      const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
      return { r, g, b, hex, x, y };
    }

    function addPicked(hex: string) {
      if (!picked.includes(hex)) picked.unshift(hex);
      clear(savedList);
      for (const hx of picked.slice(0, 16)) {
        const dot = h('span', { style: `width:22px;height:22px;border-radius:6px;border:1.5px solid var(--ink);background:${hx};display:inline-block` });
        savedList.append(
          h('div', { class: 'item' },
            dot,
            h('div', { class: 'item-name' }, hx),
            h('button', { class: 'btn small', onClick: () => void copyText(hx, status) }, t('c.copy')),
          ),
        );
      }
      void copyText(hex, status);
    }

    mainCanvas.addEventListener('mousemove', (ev) => {
      const px = readPixelAt(ev);
      if (!px) return;
      const [hh, ss, ll] = rgbToHsl(px.r, px.g, px.b);
      const [cc, mm, yy, kk] = rgbToCmyk(px.r, px.g, px.b);
      swatchBox.style.background = px.hex;
      readHex.textContent = px.hex;
      readMeta.textContent = `RGB(${px.r}, ${px.g}, ${px.b}) · HSL(${hh}°, ${ss}%, ${ll}%) · CMYK(${cc},${mm},${yy},${kk}) · (${px.x}, ${px.y})`;
    });

    mainCanvas.addEventListener('click', (ev) => {
      const px = readPixelAt(ev);
      if (px) addPicked(px.hex);
    });

    return () => bmp?.close();
  },
};

export const backgroundRemover: Tool = {
  id: 'background-remover',
  name: 'Background Remover',
  description: 'Remove solid or uneven image backgrounds locally via smart corner flood-fill or click-to-erase.',
  category: 'Images',
  keywords: ['background remover', 'transparent', 'cutout', 'png', 'erase', 'chroma key', 'magic wand'],
  icon: '✂️',
  mount(root) {
    let origData: ImageData | null = null;
    let imgW = 0;
    let imgH = 0;
    let fileName = 'cutout.png';
    let seedPoints: [number, number][] = [];

    const canvas = h('canvas', { style: 'max-width:100%;max-height:50vh;display:block;margin:0 auto;cursor:crosshair' });
    const stage = h('div', { class: 'panel checker', hidden: true }, canvas);
    const tolVal = h('span', { class: 'val' }, '32');
    const tolIn = h('input', { type: 'range', min: '5', max: '120', value: '32', onInput: () => { tolVal.textContent = tolIn.value; applyCutout(); } });
    const modeSel = h('select', { onChange: applyCutout },
      h('option', { value: 'flood' }, t('t.bgRem.modeFlood')),
      h('option', { value: 'global' }, t('t.bgRem.modeGlobal')),
    );
    const softIn = h('input', { type: 'checkbox', checked: true, onChange: applyCutout });
    const autoBtn = h('button', { class: 'btn primary', disabled: true, onClick: autoCorners }, t('t.bgRem.autoCorners'));
    const resetBtn = h('button', { class: 'btn ghost', disabled: true, onClick: () => { seedPoints = []; applyCutout(); } }, t('c.reset'));
    const dlBtn = h('button', { class: 'btn', disabled: true, onClick: onDownload }, t('c.download'));
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      dropzone({
        accept: 'image/*',
        multiple: false,
        title: t('t.bgRem.dropTitle'),
        onFiles: (files) => void loadFile(files[0]),
      }),
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.bgRem.mode'), modeSel),
        h('label', {}, h('span', {}, t('t.bgRem.tolerance'), ' ', tolVal), tolIn),
        h('label', { class: 'checks' }, h('span', {}, softIn, t('t.bgRem.feather'))),
      ),
      h('div', { class: 'row' }, autoBtn, resetBtn, h('span', { class: 'spacer' }), dlBtn),
      stage,
      h('p', { class: 'fine' }, t('t.bgRem.note')),
      status,
    );

    async function loadFile(f: File) {
      try {
        const bmp = await decodeImg(f);
        // Cap working mask at max 1800px for smooth zero-lag BFS flood fill in browser RAM
        const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
        imgW = Math.max(1, Math.round(bmp.width * scale));
        imgH = Math.max(1, Math.round(bmp.height * scale));
        canvas.width = imgW;
        canvas.height = imgH;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(bmp, 0, 0, imgW, imgH);
        bmp.close();
        origData = ctx.getImageData(0, 0, imgW, imgH);
        fileName = f.name;
        stage.hidden = false;
        autoBtn.disabled = false;
        resetBtn.disabled = false;
        dlBtn.disabled = false;
        autoCorners();
      } catch {
        status.className = 'status bad';
        status.textContent = t('c.cannotReadImage');
      }
    }

    function autoCorners() {
      if (!origData) return;
      seedPoints = [
        [0, 0],
        [imgW - 1, 0],
        [0, imgH - 1],
        [imgW - 1, imgH - 1],
      ];
      applyCutout();
    }

    function applyCutout() {
      if (!origData) return;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const out = new ImageData(new Uint8ClampedArray(origData.data), imgW, imgH);
      if (seedPoints.length === 0) {
        ctx.putImageData(out, 0, 0);
        status.textContent = t('t.bgRem.clickHint');
        status.className = 'status';
        return;
      }

      const d = out.data;
      const tol = Number(tolIn.value);
      const tolSq = tol * tol * 3;
      const softSq = (tol * 1.35) * (tol * 1.35) * 3;
      const feather = softIn.checked;
      let removed = 0;

      if (modeSel.value === 'global') {
        const samples = seedPoints.map(([sx, sy]) => {
          const idx = (sy * imgW + sx) * 4;
          return [d[idx], d[idx + 1], d[idx + 2]] as [number, number, number];
        });
        for (let i = 0; i < imgW * imgH; i++) {
          const off = i * 4;
          let minSq = Infinity;
          for (const [sr, sg, sb] of samples) {
            const dr = d[off] - sr, dg = d[off + 1] - sg, db = d[off + 2] - sb;
            const sq = dr * dr + dg * dg + db * db;
            if (sq < minSq) minSq = sq;
          }
          if (minSq <= tolSq) {
            d[off + 3] = 0;
            removed++;
          } else if (feather && minSq < softSq) {
            const ratio = (minSq - tolSq) / Math.max(1, softSq - tolSq);
            d[off + 3] = Math.round(d[off + 3] * ratio);
          }
        }
      } else {
        const visited = new Uint8Array(imgW * imgH);
        const queue = new Int32Array(imgW * imgH);
        let head = 0;
        let tail = 0;
        const seedColors = new Uint8Array(imgW * imgH * 3);
        for (const [sx, sy] of seedPoints) {
          const p = sy * imgW + sx;
          if (!visited[p]) {
            visited[p] = 1;
            queue[tail++] = p;
            const off = p * 4;
            seedColors[p * 3] = d[off];
            seedColors[p * 3 + 1] = d[off + 1];
            seedColors[p * 3 + 2] = d[off + 2];
          }
        }
        while (head < tail) {
          const p = queue[head++];
          const off = p * 4;
          d[off + 3] = 0;
          removed++;
          const sr = seedColors[p * 3];
          const sg = seedColors[p * 3 + 1];
          const sb = seedColors[p * 3 + 2];
          const x = p % imgW;
          const y = (p - x) / imgW;
          const neighbors: number[] = [];
          if (x > 0) neighbors.push(p - 1);
          if (x + 1 < imgW) neighbors.push(p + 1);
          if (y > 0) neighbors.push(p - imgW);
          if (y + 1 < imgH) neighbors.push(p + imgW);
          for (const np of neighbors) {
            if (visited[np]) continue;
            const noff = np * 4;
            const dr = d[noff] - sr, dg = d[noff + 1] - sg, db = d[noff + 2] - sb;
            const distSq = dr * dr + dg * dg + db * db;
            if (distSq <= tolSq) {
              visited[np] = 1;
              seedColors[np * 3] = sr;
              seedColors[np * 3 + 1] = sg;
              seedColors[np * 3 + 2] = sb;
              queue[tail++] = np;
            } else if (feather && distSq < softSq) {
              d[noff + 3] = Math.round(d[noff + 3] * ((distSq - tolSq) / Math.max(1, softSq - tolSq)));
            }
          }
        }
      }

      ctx.putImageData(out, 0, 0);
      status.className = 'status ok';
      status.textContent = `${t('c.done')} · ${formatNumber(Math.round((removed / (imgW * imgH)) * 100))}%`;
    }

    canvas.addEventListener('click', (ev) => {
      if (!origData) return;
      const rect = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(imgW - 1, Math.floor(((ev.clientX - rect.left) / rect.width) * imgW)));
      const y = Math.max(0, Math.min(imgH - 1, Math.floor(((ev.clientY - rect.top) / rect.height) * imgH)));
      seedPoints.push([x, y]);
      applyCutout();
    });

    function onDownload() {
      canvas.toBlob((blob) => {
        if (!blob) return;
        download(blob, `${baseName(fileName)}-cutout.png`);
      }, 'image/png');
    }
  },
};
