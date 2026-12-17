import type { Tool } from '../types';
import { h, dropzone, formatBytes, download, baseName } from '../ui';
import { t } from '../i18n';

function encodeWavFromAudioBuffer(buf: AudioBuffer, targetChannels: 1 | 2, gain = 1): Uint8Array {
  const chCount = Math.min(targetChannels, Math.max(1, targetChannels));
  const length = buf.length;
  const sampleRate = buf.sampleRate;
  const bytesPerSample = 2;
  const blockAlign = chCount * bytesPerSample;
  const dataSize = length * blockAlign;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, chCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const left = buf.getChannelData(0);
  const right = buf.numberOfChannels > 1 ? buf.getChannelData(1) : left;
  let offset = 44;
  for (let i = 0; i < length; i++) {
    if (chCount === 1) {
      const s = Math.max(-1, Math.min(1, ((left[i] + right[i]) / (buf.numberOfChannels > 1 ? 2 : 1)) * gain));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    } else {
      const sL = Math.max(-1, Math.min(1, left[i] * gain));
      const sR = Math.max(-1, Math.min(1, right[i] * gain));
      view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7fff, true);
      view.setInt16(offset + 2, sR < 0 ? sR * 0x8000 : sR * 0x7fff, true);
      offset += 4;
    }
  }
  return new Uint8Array(out);
}

export const audioConverter: Tool = {
  id: 'audio-converter',
  name: 'Audio Converter',
  description: 'Decode local audio/video tracks and export WAV PCM or WebM audio with sample-rate & trim options.',
  category: 'Media',
  keywords: ['audio', 'converter', 'wav', 'webm', 'mp3', 'ogg', 'sample rate', 'trim', 'sound'],
  icon: '🎵',
  mount(root) {
    let decoded: AudioBuffer | null = null;
    let srcFile: File | null = null;
    let srcUrl = '';
    let outUrl = '';
    let outBlob: Blob | null = null;
    let outExt = 'wav';

    const audioEl = h('audio', { controls: true, style: 'width:100%' });
    const outAudio = h('audio', { controls: true, style: 'width:100%' });
    const outCard = h('div', { class: 'panel', hidden: true }, outAudio);
    const rateSel = h('select', {},
      h('option', { value: '0' }, t('t.imgs.same')),
      h('option', { value: '48000' }, '48,000 Hz'),
      h('option', { value: '44100' }, '44,100 Hz'),
      h('option', { value: '22050' }, '22,050 Hz'),
      h('option', { value: '16000' }, '16,000 Hz'),
    );
    const chSel = h('select', {},
      h('option', { value: '2' }, t('t.aud.stereo')),
      h('option', { value: '1' }, t('t.aud.mono')),
    );
    const fmtSel = h('select', {},
      h('option', { value: 'wav' }, 'WAV (Uncompressed PCM)'),
      h('option', { value: 'webm' }, 'WebM / Opus (Compact)'),
    );
    const trimStartIn = h('input', { type: 'number', class: 'field', min: '0', step: '0.1', value: '0' });
    const trimEndIn = h('input', { type: 'number', class: 'field', min: '0', step: '0.1', value: '0' });
    const normCheck = h('input', { type: 'checkbox' });
    const goBtn = h('button', { class: 'btn primary', disabled: true, onClick: () => void convert() }, t('t.aud.convert'));
    const dlBtn = h('button', { class: 'btn', disabled: true, onClick: () => outBlob && download(outBlob, `${baseName(srcFile?.name ?? 'audio')}.${outExt}`) }, t('c.download'));
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      dropzone({
        accept: 'audio/*,video/*',
        multiple: false,
        title: t('t.aud.dropTitle'),
        onFiles: (files) => void loadAudio(files[0]),
      }),
      h('div', { class: 'panel' }, audioEl),
      h('div', { class: 'panel controls' },
        h('label', {}, t('c.format'), fmtSel),
        h('label', {}, t('t.aud.sampleRate'), rateSel),
        h('label', {}, t('t.aud.channels'), chSel),
        h('label', {}, t('t.aud.trimStart'), trimStartIn),
        h('label', {}, t('t.aud.trimEnd'), trimEndIn),
        h('label', { class: 'checks' }, h('span', {}, normCheck, t('t.aud.normalize'))),
      ),
      h('div', { class: 'row' }, goBtn, dlBtn),
      outCard,
      h('p', { class: 'fine' }, t('t.aud.note')),
      status,
    );

    async function loadAudio(f: File) {
      srcFile = f;
      goBtn.disabled = true;
      status.className = 'status';
      status.textContent = t('c.reading');
      try {
        if (srcUrl) URL.revokeObjectURL(srcUrl);
        srcUrl = URL.createObjectURL(f);
        audioEl.src = srcUrl;
        const ctx = new AudioContext();
        try {
          decoded = await ctx.decodeAudioData(await f.arrayBuffer());
        } finally {
          void ctx.close();
        }
        trimStartIn.value = '0';
        trimEndIn.value = decoded.duration.toFixed(2);
        chSel.value = decoded.numberOfChannels === 1 ? '1' : '2';
        goBtn.disabled = false;
        status.textContent = `${f.name} · ${decoded.sampleRate} Hz · ${decoded.duration.toFixed(2)}s · ${formatBytes(f.size)}`;
      } catch {
        status.className = 'status bad';
        status.textContent = t('t.aud.decodeErr');
      }
    }

    async function convert() {
      if (!decoded) return;
      goBtn.disabled = true;
      dlBtn.disabled = true;
      status.className = 'status';
      status.textContent = t('c.working');
      try {
        const sSec = Math.max(0, Math.min(decoded.duration, Number(trimStartIn.value) || 0));
        const eSec = Math.max(sSec + 0.05, Math.min(decoded.duration, Number(trimEndIn.value) || decoded.duration));
        const targetRate = Number(rateSel.value) || decoded.sampleRate;
        const channels = Number(chSel.value) === 1 ? 1 : 2;
        const lengthSamples = Math.max(1, Math.round((eSec - sSec) * targetRate));

        const offline = new OfflineAudioContext(channels, lengthSamples, targetRate);
        const srcNode = offline.createBufferSource();
        srcNode.buffer = decoded;
        srcNode.connect(offline.destination);
        srcNode.start(0, sSec, eSec - sSec);
        const rendered = await offline.startRendering();

        let gain = 1;
        if (normCheck.checked) {
          let peak = 0;
          for (let c = 0; c < rendered.numberOfChannels; c++) {
            const arr = rendered.getChannelData(c);
            for (let i = 0; i < arr.length; i++) peak = Math.max(peak, Math.abs(arr[i]));
          }
          if (peak > 0.001) gain = Math.min(10, 0.98 / peak);
        }

        if (fmtSel.value === 'wav') {
          const wavBytes = encodeWavFromAudioBuffer(rendered, channels as 1 | 2, gain);
          outExt = 'wav';
          outBlob = new Blob([wavBytes as unknown as BlobPart], { type: 'audio/wav' });
        } else {
          if (typeof MediaRecorder === 'undefined') throw new Error(t('t.aud.noWebm'));
          const playCtx = new AudioContext({ sampleRate: targetRate });
          const dest = playCtx.createMediaStreamDestination();
          const gainNode = playCtx.createGain();
          gainNode.gain.value = gain;
          const player = playCtx.createBufferSource();
          player.buffer = rendered;
          player.connect(gainNode).connect(dest);
          const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
          const rec = new MediaRecorder(dest.stream, { mimeType: mime, audioBitsPerSecond: 128_000 });
          const chunks: Blob[] = [];
          outBlob = await new Promise<Blob>((resolve, reject) => {
            rec.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
            rec.onstop = () => { void playCtx.close(); resolve(new Blob(chunks, { type: mime })); };
            rec.onerror = () => { void playCtx.close(); reject(new Error(t('t.aud.noWebm'))); };
            rec.start();
            player.onended = () => rec.stop();
            player.start();
          });
          outExt = 'webm';
        }

        if (outUrl) URL.revokeObjectURL(outUrl);
        outUrl = URL.createObjectURL(outBlob);
        outAudio.src = outUrl;
        outCard.hidden = false;
        dlBtn.disabled = false;
        status.className = 'status ok';
        status.textContent = `${t('c.done')} · ${formatBytes(outBlob.size)}`;
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      } finally {
        goBtn.disabled = false;
      }
    }

    return () => {
      if (srcUrl) URL.revokeObjectURL(srcUrl);
      if (outUrl) URL.revokeObjectURL(outUrl);
    };
  },
};

export const videoCompressor: Tool = {
  id: 'video-compressor',
  name: 'Video Compressor',
  description: 'Downscale and re-encode local videos to compact WebM entirely in your browser.',
  category: 'Media',
  keywords: ['video', 'compress', 'shrink', 'webm', 'bitrate', 'resolution', 'reduce size'],
  icon: '🗜️',
  mount(root) {
    let srcFile: File | null = null;
    let srcUrl = '';
    let outUrl = '';
    let outBlob: Blob | null = null;
    let cancelled = false;

    const preview = h('video', { controls: true, playsinline: true, style: 'max-width:100%;max-height:36vh;border-radius:8px;display:block;margin:0 auto' });
    const resSel = h('select', {},
      h('option', { value: '0' }, t('t.imgs.same')),
      h('option', { value: '1280' }, '720p HD (1280w)'),
      h('option', { value: '854', selected: true }, '480p SD (854w)'),
      h('option', { value: '640' }, '360p Compact (640w)'),
    );
    const brSel = h('select', {},
      h('option', { value: '2000000' }, '2.0 Mbps'),
      h('option', { value: '1000000', selected: true }, '1.0 Mbps'),
      h('option', { value: '500000' }, '500 Kbps'),
      h('option', { value: '250000' }, '250 Kbps'),
    );
    const muteIn = h('input', { type: 'checkbox' });
    const goBtn = h('button', { class: 'btn primary', disabled: true, onClick: () => void compress() }, t('t.vcomp.start'));
    const dlBtn = h('button', { class: 'btn', disabled: true, onClick: () => outBlob && download(outBlob, `${baseName(srcFile?.name ?? 'video')}-compressed.webm`) }, t('c.download'));
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      dropzone({
        accept: 'video/*',
        multiple: false,
        title: t('t.vcomp.dropTitle'),
        onFiles: (files) => loadFile(files[0]),
      }),
      h('div', { class: 'panel' }, preview),
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.vcomp.resolution'), resSel),
        h('label', {}, t('t.vcomp.bitrate'), brSel),
        h('label', { class: 'checks' }, h('span', {}, muteIn, t('t.vcomp.mute'))),
      ),
      h('div', { class: 'row' }, goBtn, dlBtn),
      h('p', { class: 'fine' }, t('t.vcomp.note')),
      status,
    );

    function loadFile(f: File) {
      srcFile = f;
      if (srcUrl) URL.revokeObjectURL(srcUrl);
      srcUrl = URL.createObjectURL(f);
      preview.src = srcUrl;
      preview.onloadedmetadata = () => {
        goBtn.disabled = false;
        status.className = 'status';
        status.textContent = `${f.name} · ${preview.videoWidth}×${preview.videoHeight} · ${formatBytes(f.size)}`;
      };
      preview.onerror = () => {
        status.className = 'status bad';
        status.textContent = t('t.vgif.unsupported');
      };
    }

    async function compress() {
      if (!srcFile || !srcUrl) return;
      if (typeof MediaRecorder === 'undefined') {
        status.className = 'status bad';
        status.textContent = t('t.vcomp.noRecorder');
        return;
      }
      cancelled = false;
      goBtn.disabled = true;
      dlBtn.disabled = true;
      const vid = document.createElement('video');
      vid.src = srcUrl;
      vid.muted = muteIn.checked;
      vid.playsInline = true;

      try {
        await new Promise<void>((res, rej) => {
          vid.onloadedmetadata = () => res();
          vid.onerror = () => rej(new Error(t('t.vgif.unsupported')));
        });
        const targetMaxW = Number(resSel.value) || vid.videoWidth;
        const scale = Math.min(1, targetMaxW / Math.max(1, vid.videoWidth));
        const w = Math.max(2, Math.round(vid.videoWidth * scale) & ~1);
        const hPx = Math.max(2, Math.round(vid.videoHeight * scale) & ~1);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = hPx;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error(t('c.canvasUnavailable'));

        const stream = canvas.captureStream(30);
        // Optionally mix audio track when captureStream on video element supports it
        const vidWithCapture = vid as HTMLVideoElement & { captureStream?: () => MediaStream };
        if (!muteIn.checked && typeof vidWithCapture.captureStream === 'function') {
          const vStream = vidWithCapture.captureStream();
          vStream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
        }

        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
          ? 'video/webm;codecs=vp8'
          : 'video/webm';
        const rec = new MediaRecorder(stream, {
          mimeType: mime,
          videoBitsPerSecond: Number(brSel.value) || 1_000_000,
        });
        const chunks: Blob[] = [];
        rec.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };

        let raf = 0;
        const drawLoop = () => {
          if (cancelled || vid.ended || vid.paused) return;
          ctx.drawImage(vid, 0, 0, w, hPx);
          const pct = vid.duration > 0 ? Math.min(99, Math.round((vid.currentTime / vid.duration) * 100)) : 0;
          status.textContent = `${t('c.working')} ${pct}%`;
          raf = requestAnimationFrame(drawLoop);
        };

        outBlob = await new Promise<Blob>((resolve, reject) => {
          rec.onstop = () => {
            cancelAnimationFrame(raf);
            resolve(new Blob(chunks, { type: mime }));
          };
          rec.onerror = () => {
            cancelAnimationFrame(raf);
            reject(new Error(t('t.vcomp.noRecorder')));
          };
          vid.onended = () => {
            if (rec.state === 'recording') rec.stop();
          };
          rec.start(250);
          void vid.play().then(drawLoop).catch((e) => {
            if (rec.state === 'recording') rec.stop();
            reject(e);
          });
        });

        if (outUrl) URL.revokeObjectURL(outUrl);
        outUrl = URL.createObjectURL(outBlob);
        preview.src = outUrl;
        dlBtn.disabled = false;
        status.className = 'status ok';
        status.textContent = `${t('c.done')} · ${formatBytes(srcFile.size)} → ${formatBytes(outBlob.size)}`;
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      } finally {
        goBtn.disabled = false;
      }
    }

    return () => {
      cancelled = true;
      if (srcUrl) URL.revokeObjectURL(srcUrl);
      if (outUrl) URL.revokeObjectURL(outUrl);
    };
  },
};
