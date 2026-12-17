import type { Tool } from '../types';
import { h, dropzone, download, copyText } from '../ui';
import { loadPipeline, aiNote, fail, type Runner } from '../ai';
import { t } from '../i18n';

async function toMono16k(file: File): Promise<Float32Array> {
  const ctx = new AudioContext({ sampleRate: 16000 });
  try {
    const buf = await ctx.decodeAudioData(await file.arrayBuffer());
    if (buf.numberOfChannels === 1) return buf.getChannelData(0);
    const a = buf.getChannelData(0), b = buf.getChannelData(1), out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = (a[i] + b[i]) / 2;
    return out;
  } finally { void ctx.close(); }
}

export const speechToText: Tool = {
  id: 'speech-to-text', name: 'Speech to Text', description: 'AI transcription of audio or video, running on your device.', category: 'Media',
  keywords: ['transcribe', 'speech', 'audio', 'whisper', 'voice', 'subtitles', 'ai', 'mp3', 'wav'], icon: '🎙️',
  mount(root) {
    let model = 'Xenova/whisper-tiny.en'; const cache = new Map<string, Promise<Runner>>(); let busy = false;
    const status = h('div', { class: 'status', role: 'status' });
    const out = h('textarea', { class: 'code', style: 'min-height:26vh', placeholder: t('t.stt.outPh') });
    const sel = h('select', { onChange: (e: Event) => (model = (e.target as HTMLSelectElement).value) }, h('option', { value: 'Xenova/whisper-tiny.en' }, t('t.stt.enFast')), h('option', { value: 'Xenova/whisper-tiny' }, t('t.stt.multi')));
    root.append(h('div', { class: 'panel controls' }, h('label', {}, t('t.stt.model'), sel)),
      dropzone({ accept: 'audio/*,video/*', multiple: false, title: t('t.stt.dropTitle'), hint: t('t.stt.dropHint'), onFiles: (f) => void go(f[0]) }),
      status, out, h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => void copyText(out.value, status) }, t('c.copy')), h('button', { class: 'btn ghost', onClick: () => out.value && download(new Blob([out.value], { type: 'text/plain' }), 'transcript.txt') }, t('t.stt.dlTxt'))), aiNote('~40–75 MB'));
    async function go(f: File) {
      if (busy) return; busy = true; out.value = '';
      try {
        if (!cache.has(model)) cache.set(model, loadPipeline('automatic-speech-recognition', model, status));
        const run = await cache.get(model)!;
        status.textContent = t('t.stt.decoding'); const audio = await toMono16k(f);
        status.textContent = t('t.stt.transcribing');
        const r = (await run(audio, { chunk_length_s: 30, stride_length_s: 5 })) as { text: string };
        out.value = r.text.trim(); status.className = 'status ok'; status.textContent = t('c.done');
      } catch (e) { cache.delete(model); fail(status, e); } finally { busy = false; }
    }
  },
};
