import type { Tool } from '../types';
import { h, clear, dropzone, formatBytes, download, toBlob, baseName } from '../ui';
import { encodeGif, type GifFrameInput } from '../gif';
import { t, formatNumber } from '../i18n';

async function decodeBitmap(file: File): Promise<ImageBitmap> {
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

export const gifMaker: Tool = {
  id: 'gif-maker',
  name: 'GIF Maker',
  description: 'Combine multiple images into a looping animated GIF with custom frame delay and size.',
  category: 'Images',
  keywords: ['gif', 'maker', 'animate', 'frames', 'slideshow', 'png to gif', 'jpg to gif'],
  icon: '🎞️',
  mount(root) {
    interface FrameItem { file: File; url: string }
    const frames: FrameItem[] = [];
    let outBlob: Blob | null = null;
    let outUrl = '';

    const delayIn = h('input', { type: 'number', class: 'field', min: '20', max: '5000', step: '10', value: '350' });
    const widthIn = h('input', { type: 'number', class: 'field', min: '64', max: '1280', value: '480' });
    const fitSel = h('select', {},
      h('option', { value: 'contain' }, t('t.gif.fitContain')),
      h('option', { value: 'cover' }, t('t.gif.fitCover')),
    );
    const frameList = h('div', { class: 'results' });
    const previewImg = h('img', { style: 'max-width:100%;max-height:42vh;border-radius:8px;display:block;margin:0 auto' });
    const previewBox = h('div', { class: 'panel checker', hidden: true }, previewImg);
    const buildBtn = h('button', { class: 'btn primary', disabled: true, onClick: () => void makeAnimation() }, t('t.gif.create'));
    const dlBtn = h('button', { class: 'btn', disabled: true, onClick: () => outBlob && download(outBlob, 'animation.gif') }, t('c.download'));
    const clearBtn = h('button', { class: 'btn ghost', disabled: true, onClick: resetAll }, t('c.clear'));
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      dropzone({
        accept: 'image/*',
        multiple: true,
        title: t('t.gif.dropImages'),
        onFiles: (files) => {
          for (const f of files) frames.push({ file: f, url: URL.createObjectURL(f) });
          renderFrames();
        },
      }),
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.gif.delayMs'), delayIn),
        h('label', {}, t('t.gif.widthPx'), widthIn),
        h('label', {}, t('t.gif.fit'), fitSel),
      ),
      h('div', { class: 'row' }, clearBtn, h('span', { class: 'spacer' }), buildBtn, dlBtn),
      frameList,
      previewBox,
      status,
    );

    function resetAll() {
      frames.forEach((f) => URL.revokeObjectURL(f.url));
      frames.length = 0;
      if (outUrl) URL.revokeObjectURL(outUrl);
      outUrl = '';
      outBlob = null;
      previewBox.hidden = true;
      dlBtn.disabled = true;
      status.textContent = '';
      renderFrames();
    }

    function renderFrames() {
      clear(frameList);
      buildBtn.disabled = frames.length === 0;
      clearBtn.disabled = frames.length === 0;
      frames.forEach((fr, idx) => {
        const up = h('button', { class: 'btn small ghost', 'aria-label': t('c.moveUp'), disabled: idx === 0, onClick: () => { const [x] = frames.splice(idx, 1); frames.splice(idx - 1, 0, x); renderFrames(); } }, '↑');
        const dn = h('button', { class: 'btn small ghost', 'aria-label': t('c.moveDown'), disabled: idx === frames.length - 1, onClick: () => { const [x] = frames.splice(idx, 1); frames.splice(idx + 1, 0, x); renderFrames(); } }, '↓');
        const rm = h('button', { class: 'icon-btn', 'aria-label': t('c.remove'), onClick: () => { URL.revokeObjectURL(fr.url); frames.splice(idx, 1); renderFrames(); } }, '✕');
        const thumb = h('img', { src: fr.url, style: 'width:36px;height:36px;object-fit:cover;border-radius:4px' });
        frameList.append(h('div', { class: 'item' }, thumb, h('div', { class: 'item-name' }, `${formatNumber(idx + 1)}. ${fr.file.name}`), up, dn, rm));
      });
    }

    async function makeAnimation() {
      if (!frames.length) return;
      buildBtn.disabled = true;
      dlBtn.disabled = true;
      status.className = 'status';
      status.textContent = t('c.working');
      try {
        const targetW = Math.max(64, Math.min(1280, Math.round(Number(widthIn.value) || 480)));
        const delayMs = Math.max(20, Math.min(5000, Math.round(Number(delayIn.value) || 350)));
        const firstBmp = await decodeBitmap(frames[0].file);
        const targetH = Math.max(32, Math.round((firstBmp.height / firstBmp.width) * targetW));
        firstBmp.close();

        const c = document.createElement('canvas');
        c.width = targetW;
        c.height = targetH;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error(t('c.canvasUnavailable'));

        const gifFrames: GifFrameInput[] = [];
        for (let i = 0; i < frames.length; i++) {
          status.textContent = `${t('c.working')} ${formatNumber(i + 1)} / ${formatNumber(frames.length)}`;
          const bmp = await decodeBitmap(frames[i].file);
          ctx.clearRect(0, 0, targetW, targetH);
          const scale = fitSel.value === 'cover'
            ? Math.max(targetW / bmp.width, targetH / bmp.height)
            : Math.min(targetW / bmp.width, targetH / bmp.height);
          const dw = bmp.width * scale;
          const dh = bmp.height * scale;
          ctx.drawImage(bmp, (targetW - dw) / 2, (targetH - dh) / 2, dw, dh);
          bmp.close();
          const imgData = ctx.getImageData(0, 0, targetW, targetH);
          gifFrames.push({ rgba: imgData.data, width: targetW, height: targetH, delayMs });
          await new Promise((r) => setTimeout(r, 0));
        }

        const gifBytes = encodeGif(gifBytesOrCheck(gifFrames), 0);
        outBlob = toBlob(gifBytes, 'image/gif');
        if (outUrl) URL.revokeObjectURL(outUrl);
        outUrl = URL.createObjectURL(outBlob);
        previewImg.src = outUrl;
        previewBox.hidden = false;
        dlBtn.disabled = false;
        status.className = 'status ok';
        status.textContent = `${t('c.done')} · ${formatNumber(frames.length)} · ${formatBytes(outBlob.size)}`;
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.cannotReadImage');
      } finally {
        buildBtn.disabled = frames.length === 0;
      }
    }

    function gifBytesOrCheck(arr: GifFrameInput[]) {
      return arr;
    }

    return () => {
      frames.forEach((f) => URL.revokeObjectURL(f.url));
      if (outUrl) URL.revokeObjectURL(outUrl);
    };
  },
};

export const videoToGif: Tool = {
  id: 'video-to-gif',
  name: 'Video to GIF',
  description: 'Convert short local video clips (MP4, WebM) into animated GIFs with FPS and trim controls.',
  category: 'Media',
  keywords: ['video', 'gif', 'mp4 to gif', 'webm', 'clip', 'convert', 'animation'],
  icon: '📹',
  mount(root) {
    let vidUrl = '';
    let srcFile: File | null = null;
    let outBlob: Blob | null = null;
    let outUrl = '';

    const videoEl = h('video', { controls: true, muted: true, playsinline: true, style: 'max-width:100%;max-height:36vh;border-radius:8px;display:block;margin:0 auto' });
    const vidBox = h('div', { class: 'panel', hidden: true }, videoEl);
    const startIn = h('input', { type: 'number', class: 'field', min: '0', step: '0.2', value: '0' });
    const durIn = h('input', { type: 'number', class: 'field', min: '0.5', max: '15', step: '0.5', value: '4' });
    const fpsIn = h('input', { type: 'number', class: 'field', min: '2', max: '20', step: '1', value: '10' });
    const widthIn = h('input', { type: 'number', class: 'field', min: '120', max: '800', step: '20', value: '400' });
    const goBtn = h('button', { class: 'btn primary', disabled: true, onClick: () => void convert() }, t('t.vgif.convert'));
    const dlBtn = h('button', { class: 'btn', disabled: true, onClick: () => outBlob && download(outBlob, `${baseName(srcFile?.name ?? 'clip')}.gif`) }, t('c.download'));
    const previewGif = h('img', { style: 'max-width:100%;max-height:40vh;border-radius:8px;display:block;margin:0 auto' });
    const outBox = h('div', { class: 'panel checker', hidden: true }, previewGif);
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      dropzone({
        accept: 'video/*',
        multiple: false,
        title: t('t.vgif.dropTitle'),
        onFiles: (files) => loadVideo(files[0]),
      }),
      vidBox,
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.vgif.startSec'), startIn),
        h('label', {}, t('t.vgif.durationSec'), durIn),
        h('label', {}, 'FPS', fpsIn),
        h('label', {}, t('t.gif.widthPx'), widthIn),
      ),
      h('div', { class: 'row' }, goBtn, dlBtn),
      outBox,
      status,
    );

    function loadVideo(f: File) {
      srcFile = f;
      if (vidUrl) URL.revokeObjectURL(vidUrl);
      vidUrl = URL.createObjectURL(f);
      videoEl.src = vidUrl;
      videoEl.onloadedmetadata = () => {
        vidBox.hidden = false;
        durIn.value = String(Math.min(5, Math.max(0.5, Number(videoEl.duration.toFixed(1)) || 4)));
        goBtn.disabled = false;
        status.textContent = `${f.name} · ${videoEl.videoWidth}×${videoEl.videoHeight} · ${videoEl.duration.toFixed(1)}s`;
        status.className = 'status';
      };
      videoEl.onerror = () => {
        status.className = 'status bad';
        status.textContent = t('t.vgif.unsupported');
      };
    }

    function seekTo(sec: number): Promise<void> {
      return new Promise((resolve, reject) => {
        const onSeek = () => {
          videoEl.removeEventListener('seeked', onSeek);
          videoEl.removeEventListener('error', onErr);
          resolve();
        };
        const onErr = () => {
          videoEl.removeEventListener('seeked', onSeek);
          videoEl.removeEventListener('error', onErr);
          reject(new Error(t('t.vgif.unsupported')));
        };
        videoEl.addEventListener('seeked', onSeek);
        videoEl.addEventListener('error', onErr);
        videoEl.currentTime = sec;
      });
    }

    async function convert() {
      if (!videoEl.duration) return;
      goBtn.disabled = true;
      dlBtn.disabled = true;
      status.className = 'status';
      status.textContent = t('c.working');
      try {
        const start = Math.max(0, Math.min(videoEl.duration - 0.1, Number(startIn.value) || 0));
        const maxDur = Math.max(0.3, Math.min(15, videoEl.duration - start, Number(durIn.value) || 4));
        const fps = Math.max(2, Math.min(20, Math.round(Number(fpsIn.value) || 10)));
        const w = Math.max(120, Math.min(800, Math.round(Number(widthIn.value) || 400)));
        const hPx = Math.max(60, Math.round((videoEl.videoHeight / videoEl.videoWidth) * w));
        const count = Math.max(2, Math.min(150, Math.round(maxDur * fps)));
        const delayMs = Math.round(1000 / fps);

        const c = document.createElement('canvas');
        c.width = w;
        c.height = hPx;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error(t('c.canvasUnavailable'));

        const frames: GifFrameInput[] = [];
        for (let i = 0; i < count; i++) {
          const ts = Math.min(videoEl.duration - 0.02, start + i / fps);
          status.textContent = `${t('c.working')} ${formatNumber(i + 1)} / ${formatNumber(count)}`;
          await seekTo(ts);
          ctx.drawImage(videoEl, 0, 0, w, hPx);
          const data = ctx.getImageData(0, 0, w, hPx).data;
          frames.push({ rgba: data, width: w, height: hPx, delayMs });
        }

        const gifBytes = encodeGif(frames, 0);
        outBlob = toBlob(gifBytes, 'image/gif');
        if (outUrl) URL.revokeObjectURL(outUrl);
        outUrl = URL.createObjectURL(outBlob);
        previewGif.src = outUrl;
        outBox.hidden = false;
        dlBtn.disabled = false;
        status.className = 'status ok';
        status.textContent = `${t('c.done')} · ${formatNumber(count)} · ${formatBytes(outBlob.size)}`;
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      } finally {
        goBtn.disabled = false;
      }
    }

    return () => {
      if (vidUrl) URL.revokeObjectURL(vidUrl);
      if (outUrl) URL.revokeObjectURL(outUrl);
    };
  },
};
