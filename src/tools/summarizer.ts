import type { Tool } from '../types';
import { h, copyText } from '../ui';
import { loadPipeline, aiNote, fail, type Runner } from '../ai';
import { t } from '../i18n';

const MAX_CHARS = 4000;

export const summarizer: Tool = {
  id: 'summarizer', name: 'AI Summarizer', description: 'Summarize articles and notes with an AI model that runs on your device.', category: 'Text',
  keywords: ['summarize', 'summary', 'tldr', 'shorten', 'ai', 'article', 'notes'], icon: '✨',
  mount(root) {
    let runner: Promise<Runner> | undefined, busy = false, tokens = 90;
    const status = h('div', { class: 'status', role: 'status' }), out = h('div', { class: 'out' }, t('t.sum.init'));
    const text = h('textarea', { class: 'code', style: 'min-height:26vh', placeholder: t('t.sum.ph', { max: MAX_CHARS }) });
    const len = h('select', { onChange: (e: Event) => (tokens = Number((e.target as HTMLSelectElement).value)) }, h('option', { value: '50' }, t('t.sum.short')), h('option', { value: '90', selected: true }, t('t.sum.medium')), h('option', { value: '150' }, t('t.sum.long')));
    const btn = h('button', { class: 'btn primary', onClick: () => void go() }, t('t.sum.btn'));
    root.append(text, h('div', { class: 'row' }, h('label', {}, t('t.sum.length'), len), h('span', { class: 'spacer' }), btn), status, out,
      h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => void copyText(out.textContent ?? '', status) }, t('c.copy'))), aiNote('~300 MB'));
    async function go() {
      const src = text.value.trim().slice(0, MAX_CHARS); if (!src || busy) return; busy = true; btn.disabled = true;
      try {
        runner ??= loadPipeline('summarization', 'Xenova/distilbart-cnn-6-6', status);
        const run = await runner; status.className = 'status'; status.textContent = t('t.sum.working');
        const r = (await run(src, { max_new_tokens: tokens, min_length: Math.min(20, tokens / 2) })) as { summary_text: string }[];
        out.textContent = r[0]?.summary_text?.trim() || t('t.sum.none'); status.className = 'status ok'; status.textContent = t('c.done');
      } catch (e) { runner = undefined; fail(status, e); } finally { busy = false; btn.disabled = false; }
    }
  },
};
