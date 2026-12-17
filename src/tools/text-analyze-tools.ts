import type { Tool } from '../types';
import { h, clear, copyText, download } from '../ui';
import { analyzeReadability } from '../crypto-engines';
import { t, formatNumber } from '../i18n';

function fmtDurationSec(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

export const readingTime: Tool = {
  id: 'reading-time',
  name: 'Reading Time Calculator',
  description: 'Estimate reading and speaking durations across slow, average, and custom WPM speeds.',
  category: 'Text',
  keywords: ['reading time', 'wpm', 'speaking time', 'words', 'duration', 'article'],
  icon: '⏱️',
  mount(root) {
    const wpmIn = h('input', { type: 'number', class: 'field', min: '60', max: '1000', value: '220', onInput: calc });
    const inp = h('textarea', { class: 'code', style: 'min-height:22vh', placeholder: t('t.readTime.ph'), onInput: calc });
    const resEl = h('div', { class: 'results' });

    root.append(
      h('div', { class: 'panel controls' }, h('label', {}, t('t.readTime.wpm'), wpmIn)),
      inp,
      resEl,
    );

    function calc() {
      clear(resEl);
      const words = (inp.value.trim().match(/\S+/g) ?? []).length;
      const customWpm = Math.max(60, Number(wpmIn.value) || 220);
      const rows: [string, string][] = [
        [t('t.readTime.words'), formatNumber(words)],
        [t('t.readTime.custom', { wpm: customWpm }), fmtDurationSec((words / customWpm) * 60)],
        [t('t.readTime.slow'), fmtDurationSec((words / 150) * 60)],
        [t('t.readTime.avg'), fmtDurationSec((words / 220) * 60)],
        [t('t.readTime.fast'), fmtDurationSec((words / 300) * 60)],
        [t('t.readTime.speaking'), fmtDurationSec((words / 130) * 60)],
      ];
      rows.forEach(([k, v]) => resEl.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, k), h('div', { class: 'item-meta' }, v))));
    }
    calc();
  },
};

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'is', 'are', 'was', 'were', 'be', 'been', 'by', 'as', 'it', 'this', 'that', 'from', 'you', 'your',
]);

export const wordFrequency: Tool = {
  id: 'word-frequency',
  name: 'Word Frequency Counter',
  description: 'Count and rank the most common words or phrases in text with stopword filtering and CSV export.',
  category: 'Text',
  keywords: ['word frequency', 'ngram', 'count', 'words', 'seo', 'occurrences'],
  icon: '📶',
  mount(root) {
    const ngramSel = h('select', { onChange: analyze },
      h('option', { value: '1' }, '1-word'),
      h('option', { value: '2' }, '2-word'),
      h('option', { value: '3' }, '3-word'),
    );
    const stopIn = h('input', { type: 'checkbox', checked: true, onChange: analyze });
    const inp = h('textarea', { class: 'code', style: 'min-height:18vh', placeholder: t('t.wordFreq.ph'), onInput: analyze });
    const list = h('div', { class: 'results' });
    const status = h('div', { class: 'status', role: 'status' });
    let lastEntries: [string, number, string][] = [];

    root.append(
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.wordFreq.ngram'), ngramSel),
        h('label', { class: 'checks' }, h('span', {}, stopIn, t('t.wordFreq.ignoreStop'))),
      ),
      inp,
      h('div', { class: 'row', style: 'margin-top:.5rem' },
        h('button', { class: 'btn', onClick: exportCsv }, t('t.wordFreq.exportCsv')),
        h('button', { class: 'btn ghost', onClick: () => { inp.value = ''; analyze(); } }, t('c.clear')),
      ),
      list,
      status,
    );

    function analyze() {
      clear(list);
      const n = Number(ngramSel.value) || 1;
      const tokens = (inp.value.toLowerCase().match(/[a-z0-9\u00C0-\u024F']+/gi) ?? [])
        .filter((w) => !(n === 1 && stopIn.checked && STOPWORDS.has(w)));
      const freq = new Map<string, number>();
      let total = 0;
      for (let i = 0; i <= tokens.length - n; i++) {
        const key = n === 1 ? tokens[i] : tokens.slice(i, i + n).join(' ');
        freq.set(key, (freq.get(key) ?? 0) + 1);
        total++;
      }
      const top = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).slice(0, 60);
      lastEntries = top.map(([w, c]) => [w, c, `${((c / Math.max(1, total)) * 100).toFixed(2)}%`]);
      for (const [w, c, pct] of lastEntries) {
        list.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, w), h('div', { class: 'item-meta' }, `${formatNumber(c)} · ${pct}`)));
      }
      status.className = 'status';
      status.textContent = `${formatNumber(freq.size)} unique · ${formatNumber(total)} total`;
    }

    function exportCsv() {
      if (!lastEntries.length) return;
      const csv = ['term,count,percent', ...lastEntries.map(([w, c, p]) => `"${w.replace(/"/g, '""')}",${c},${p}`)].join('\n');
      download(new Blob([csv], { type: 'text/csv' }), 'word-frequency.csv');
    }
  },
};

export const keywordDensity: Tool = {
  id: 'keyword-density',
  name: 'Keyword Density Checker',
  description: 'Check target SEO keyword frequency and density percentages inside articles or landing copy.',
  category: 'Text',
  keywords: ['keyword density', 'seo', 'copywriting', 'target keywords', 'percentage'],
  icon: '📈',
  mount(root) {
    const keysIn = h('input', { type: 'text', class: 'field', value: 'local tools, privacy, browser', onInput: check });
    const inp = h('textarea', {
      class: 'code',
      style: 'min-height:18vh',
      value: 'PocketKit provides local tools that run in your browser with strong privacy. Using local tools ensures zero uploads.',
      onInput: check,
    });
    const list = h('div', { class: 'results' });

    root.append(
      h('div', { class: 'panel controls' }, h('label', {}, t('t.kw.targets'), keysIn)),
      inp,
      list,
    );

    function check() {
      clear(list);
      const bodyLower = inp.value.toLowerCase();
      const totalWords = (bodyLower.match(/[a-z0-9\u00C0-\u024F']+/g) ?? []).length;
      const targets = keysIn.value.split(',').map((s) => s.trim()).filter(Boolean);
      for (const kw of targets) {
        const wordsInKw = (kw.match(/\S+/g) ?? []).length || 1;
        const escaped = kw.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const hits = bodyLower.match(new RegExp(`\\b${escaped}\\b`, 'g'))?.length ?? 0;
        const density = totalWords > 0 ? ((hits * wordsInKw) / totalWords) * 100 : 0;
        const badge = density >= 0.5 && density <= 3 ? 'status ok' : density > 3 ? 'status bad' : 'status';
        list.append(
          h('div', { class: 'item' },
            h('div', { class: 'item-name' }, kw),
            h('div', { class: `item-meta ${badge}` }, `${formatNumber(hits)}× · ${density.toFixed(2)}%`),
          ),
        );
      }
    }
    check();
  },
};

export const textToSpeech: Tool = {
  id: 'text-to-speech',
  name: 'Text to Speech',
  description: 'Read text aloud using your browser built-in voices with speed, pitch, and playback controls.',
  category: 'Text',
  keywords: ['text to speech', 'tts', 'voice', 'speak', 'read aloud', 'accessibility'],
  icon: '🔊',
  mount(root) {
    const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
    const voiceSel = h('select', {});
    const rateVal = h('span', { class: 'val' }, '1.0×');
    const rateIn = h('input', { type: 'range', min: '0.5', max: '2', step: '0.1', value: '1', onInput: () => { rateVal.textContent = `${Number(rateIn.value).toFixed(1)}×`; } });
    const pitchVal = h('span', { class: 'val' }, '1.0');
    const pitchIn = h('input', { type: 'range', min: '0.5', max: '2', step: '0.1', value: '1', onInput: () => { pitchVal.textContent = Number(pitchIn.value).toFixed(1); } });
    const inp = h('textarea', { class: 'code', style: 'min-height:18vh', placeholder: t('t.tts.ph'), value: 'PocketKit processes everything privately on your device.' });
    const status = h('div', { class: 'status', role: 'status' });
    let voices: SpeechSynthesisVoice[] = [];

    function populateVoices() {
      if (!supported) return;
      voices = window.speechSynthesis.getVoices();
      clear(voiceSel);
      if (!voices.length) {
        voiceSel.append(h('option', { value: '' }, t('t.tts.defaultVoice')));
        return;
      }
      voices.forEach((v, i) => voiceSel.append(h('option', { value: String(i) }, `${v.name} (${v.lang})`)));
    }

    if (supported) {
      populateVoices();
      window.speechSynthesis.addEventListener?.('voiceschanged', populateVoices);
    }

    const speakBtn = h('button', { class: 'btn primary', disabled: !supported, onClick: speak }, t('t.tts.speak'));
    const pauseBtn = h('button', { class: 'btn', disabled: !supported, onClick: () => supported && window.speechSynthesis.pause() }, t('c.pause'));
    const resumeBtn = h('button', { class: 'btn', disabled: !supported, onClick: () => supported && window.speechSynthesis.resume() }, t('t.tts.resume'));
    const stopBtn = h('button', { class: 'btn ghost', disabled: !supported, onClick: () => { if (supported) { window.speechSynthesis.cancel(); status.textContent = ''; } } }, t('t.tts.stop'));

    root.append(
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.tts.voice'), voiceSel),
        h('label', {}, h('span', {}, t('t.tts.speed'), ' ', rateVal), rateIn),
        h('label', {}, h('span', {}, t('t.tts.pitch'), ' ', pitchVal), pitchIn),
      ),
      inp,
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' }, speakBtn, pauseBtn, resumeBtn, stopBtn),
      status,
    );

    if (!supported) {
      status.className = 'status bad';
      status.textContent = t('t.tts.unsupported');
    }

    function speak() {
      if (!supported) return;
      const text = inp.value.trim();
      if (!text) return;
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(text);
      const vIdx = Number(voiceSel.value);
      if (voices[vIdx]) utt.voice = voices[vIdx];
      utt.rate = Number(rateIn.value) || 1;
      utt.pitch = Number(pitchIn.value) || 1;
      utt.onstart = () => { status.className = 'status'; status.textContent = t('t.tts.speaking'); };
      utt.onend = () => { status.className = 'status ok'; status.textContent = t('c.done'); };
      utt.onerror = () => { status.className = 'status bad'; status.textContent = t('c.failed'); };
      window.speechSynthesis.speak(utt);
    }

    return () => {
      if (supported) window.speechSynthesis.cancel();
    };
  },
};

export const readabilityChecker: Tool = {
  id: 'readability-checker',
  name: 'Readability Checker',
  description: 'Score any text using Flesch Reading Ease, Flesch-Kincaid Grade, Gunning Fog, SMOG, and ARI.',
  category: 'Text',
  keywords: ['readability', 'flesch', 'kincaid', 'fog', 'smog', 'grade level', 'syllables'],
  icon: '📚',
  mount(root) {
    const inp = h('textarea', {
      class: 'code',
      style: 'min-height:18vh',
      value: 'Clear writing saves readers time. Short sentences make ideas easy to understand, while complex terminology increases reading difficulty.',
      onInput: analyze,
    });
    const res = h('div', { class: 'results' });

    root.append(
      inp,
      h('div', { class: 'row', style: 'margin-top:.5rem' },
        h('button', { class: 'btn ghost', onClick: () => void copyText(inp.value) }, t('c.copy')),
      ),
      res,
    );

    function analyze() {
      clear(res);
      const r = analyzeReadability(inp.value);
      const fmt = (n: number) => formatNumber(n, { maximumFractionDigits: 2 });
      const easeLevel = r.words === 0 ? '—' : r.fleschEase >= 70 ? t('t.read.easy') : r.fleschEase >= 50 ? t('t.read.standard') : t('t.read.hard');
      const rows: [string, string][] = [
        [t('t.read.fleschEase'), `${fmt(r.fleschEase)} (${easeLevel})`],
        [t('t.read.fkGrade'), fmt(r.fkGrade)],
        [t('t.read.fog'), fmt(r.gunningFog)],
        ['SMOG Index', fmt(r.smog)],
        ['ARI', fmt(r.ari)],
        ['Coleman-Liau', fmt(r.colemanLiau)],
        [t('t.read.counts'), `${formatNumber(r.words)} / ${formatNumber(r.sentences)} / ${formatNumber(r.syllables)}`],
      ];
      rows.forEach(([k, v]) => res.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, k), h('div', { class: 'item-meta' }, v))));
    }
    analyze();
  },
};
