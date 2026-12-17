import { h } from './ui';
import { t } from './i18n';

export type Runner = (input: unknown, opts?: Record<string, unknown>) => Promise<unknown>;
interface Progress { status: string; file?: string; progress?: number }

/** Lazy-loads transformers.js (separate chunk) and a model. Models are cached by the browser after the first download. */
export async function loadPipeline(task: string, model: string, status: HTMLElement): Promise<Runner> {
  status.className = 'status'; status.textContent = t('ai.loading');
  const tf = await import('@huggingface/transformers');
  tf.env.allowLocalModels = false;
  const pct = new Map<string, number>();
  const run = await tf.pipeline(task as never, model, {
    progress_callback: (p: Progress) => {
      if (p.status === 'progress' && p.file) {
        pct.set(p.file, p.progress ?? 0);
        const avg = [...pct.values()].reduce((a, b) => a + b, 0) / pct.size;
        status.textContent = t('ai.downloading', { pct: Math.round(avg) });
      }
    },
  } as never);
  status.textContent = '';
  return run as unknown as Runner;
}

export const aiNote = (size: string): HTMLElement =>
  h('p', { class: 'fine' }, t('ai.note', { size }));

export const fail = (status: HTMLElement, e: unknown) => {
  status.className = 'status bad';
  status.textContent = e instanceof Error ? t('ai.failed', { msg: e.message }) : t('ai.error');
};
