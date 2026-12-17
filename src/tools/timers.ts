import type { Tool } from '../types';
import { h, clear } from '../ui';
import { beep, field } from '../calc';
import { t as tr } from '../i18n';

const fmt = (ms: number, cs = false) => { const t = Math.max(0, ms), m = Math.floor(t / 60000), s = Math.floor((t % 60000) / 1000); return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${cs ? '.' + String(Math.floor((t % 1000) / 10)).padStart(2, '0') : ''}`; };
const big = () => h('div', { class: 'out', style: 'font-size:3rem;font-weight:900;text-align:center;font-variant-numeric:tabular-nums' }, '00:00');

export const timerStopwatch: Tool = {
  id: 'timer-stopwatch', name: 'Timer & Stopwatch', description: 'A stopwatch with laps and a countdown timer with an alarm.', category: 'Business',
  keywords: ['timer', 'stopwatch', 'countdown', 'laps', 'alarm', 'clock', 'time'], icon: '⏱️',
  mount(root) {
    let mode = 'sw', run = false, base = 0, startAt = 0, left = 0, id: number | undefined; const laps: number[] = [];
    const disp = big(), lapBox = h('div', { class: 'results' }), status = h('div', { class: 'status', role: 'status' });
    const [mL, mI] = field(tr('t.sw.min'), '5', reset), [sL, sI] = field(tr('t.sw.sec'), '0', reset); const setBox = h('div', { class: 'controls', hidden: true }, mL, sL);
    const go = h('button', { class: 'btn primary', onClick: toggle }, tr('c.start')), lapBtn = h('button', { class: 'btn', onClick: lap }, tr('t.sw.lap')), rst = h('button', { class: 'btn ghost', onClick: reset }, tr('c.reset'));
    const tab = (m: string, l: string) => h('button', { class: `chip${m === mode ? ' on' : ''}`, onClick: (e: Event) => { mode = m; (e.target as HTMLElement).parentElement!.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === e.target)); setBox.hidden = m === 'sw'; lapBtn.hidden = m !== 'sw'; reset(); } }, l);
    root.append(h('div', { class: 'seg' }, tab('sw', tr('t.sw.sw')), tab('cd', tr('t.sw.cd'))), setBox, disp, h('div', { class: 'row', style: 'justify-content:center' }, go, lapBtn, rst), status, lapBox); reset();
    const now = () => (mode === 'sw' ? base + (run ? Date.now() - startAt : 0) : left - (run ? Date.now() - startAt : 0));
    function tick() { const t = now(); disp.textContent = fmt(mode === 'cd' ? Math.ceil(t / 1000) * 1000 : t, mode === 'sw'); if (mode === 'cd' && t <= 0) { stop(); left = 0; disp.textContent = '00:00'; status.className = 'status ok'; status.textContent = tr('t.sw.up'); beep(); go.textContent = tr('c.start'); } }
    function stop() { if (run) { if (mode === 'sw') base += Date.now() - startAt; else left -= Date.now() - startAt; } run = false; window.clearInterval(id); }
    function toggle() { if (run) { stop(); go.textContent = tr('c.start'); tick(); return; } if (mode === 'cd' && left <= 0) reset(); startAt = Date.now(); run = true; go.textContent = tr('c.pause'); status.textContent = ''; id = window.setInterval(tick, 40); }
    function lap() { if (!run && !base) return; laps.unshift(now()); clear(lapBox); laps.forEach((l, i) => lapBox.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, tr('t.sw.lapN', { n: laps.length - i })), h('div', { class: 'item-meta' }, fmt(l, true))))); }
    function reset() { stop(); base = 0; laps.length = 0; clear(lapBox); status.textContent = ''; left = Math.max(0, (Number(mI.value) || 0) * 60000 + (Number(sI.value) || 0) * 1000); go.textContent = tr('c.start'); disp.textContent = mode === 'sw' ? '00:00.00' : fmt(left); }
    return () => window.clearInterval(id);
  },
};

export const pomodoro: Tool = {
  id: 'pomodoro', name: 'Pomodoro Timer', description: 'Focus in 25-minute sprints with short and long breaks.', category: 'Business',
  keywords: ['pomodoro', 'focus', 'study', 'productivity', 'break', 'timer', 'work'], icon: '🍅',
  mount(root) {
    const MODES: [string, number][] = [[tr('t.pomo.focus'), 25], [tr('t.pomo.short'), 5], [tr('t.pomo.long'), 15]]; let cur = 0, left = MODES[0][1] * 60000, run = false, endAt = 0, id: number | undefined, done = 0;
    const disp = big(), label = h('div', { class: 'muted', style: 'text-align:center' }), status = h('div', { class: 'status', role: 'status' }), go = h('button', { class: 'btn primary', onClick: toggle }, tr('c.start'));
    root.append(h('div', { class: 'seg' }, ...MODES.map(([l], i) => h('button', { class: `chip${i === 0 ? ' on' : ''}`, onClick: (e: Event) => { pick(i); (e.target as HTMLElement).parentElement!.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === e.target)); } }, l))), disp, label,
      h('div', { class: 'row', style: 'justify-content:center' }, go, h('button', { class: 'btn ghost', onClick: () => pick(cur) }, tr('c.reset'))), status); pick(0);
    function paint() { disp.textContent = fmt(Math.ceil(left / 1000) * 1000); label.textContent = tr('t.pomo.label', { mode: MODES[cur][0], count: done }); }
    function pick(i: number) { stop(); cur = i; left = MODES[i][1] * 60000; go.textContent = tr('c.start'); status.textContent = ''; paint(); }
    function stop() { run = false; window.clearInterval(id); }
    function toggle() { if (run) { left = endAt - Date.now(); stop(); go.textContent = tr('c.start'); paint(); return; } endAt = Date.now() + left; run = true; go.textContent = tr('c.pause'); id = window.setInterval(() => { left = endAt - Date.now(); if (left <= 0) { stop(); if (cur === 0) done++; beep(); status.className = 'status ok'; status.textContent = cur === 0 ? tr('t.pomo.doneFocus') : tr('t.pomo.doneBreak'); left = 0; go.textContent = tr('c.start'); } paint(); }, 250); }
    return () => window.clearInterval(id);
  },
};
