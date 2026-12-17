import type { Tool } from '../types';
import { h } from '../ui';
import { t, formatNumber } from '../i18n';

const U: Record<string, { units: Record<string, number> }> = {
  Length: { units: { Meters: 1, Kilometers: 1000, Centimeters: 0.01, Millimeters: 0.001, Miles: 1609.344, Yards: 0.9144, Feet: 0.3048, Inches: 0.0254 } },
  Weight: { units: { Kilograms: 1, Grams: 0.001, Pounds: 0.45359237, Ounces: 0.028349523, Tonnes: 1000 } },
  Volume: { units: { Liters: 1, Milliliters: 0.001, 'US gallons': 3.785411784, 'US cups': 0.2365882365, 'Fluid ounces (US)': 0.0295735296 } },
  Data: { units: { Bytes: 1, Kilobytes: 1e3, Megabytes: 1e6, Gigabytes: 1e9, Terabytes: 1e12, KiB: 1024, MiB: 1048576, GiB: 1073741824 } },
  Speed: { units: { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, knots: 0.514444 } },
  Temperature: { units: { Celsius: 1, Fahrenheit: 1, Kelvin: 1 } },
};
const temp = (v: number, f: string, t: string) => { const c = f === 'Celsius' ? v : f === 'Fahrenheit' ? ((v - 32) * 5) / 9 : v - 273.15; return t === 'Celsius' ? c : t === 'Fahrenheit' ? (c * 9) / 5 + 32 : c + 273.15; };

export const unitConverter: Tool = {
  id: 'unit-converter', name: 'Unit Converter', description: 'Convert length, weight, volume, data size, speed and temperature.', category: 'Data',
  keywords: ['unit', 'convert', 'length', 'weight', 'temperature', 'miles', 'kg', 'celsius', 'bytes', 'metric'], icon: '⚖️',
  mount(root) {
    let cat = 'Length'; const val = h('input', { type: 'number', value: '1', onInput: calc }), from = h('select', { onChange: calc }), to = h('select', { onChange: calc }), out = h('div', { class: 'out', style: 'font-size:1.2rem;font-weight:700' });
    const catSel = h('select', { onChange: (e: Event) => { cat = (e.target as HTMLSelectElement).value; fill(); } }, ...Object.keys(U).map((k) => h('option', { value: k }, t(`t.unit.${k}`))));
    function fill() { const names = Object.keys(U[cat].units); [from, to].forEach((s, i) => { s.replaceChildren(...names.map((n) => h('option', { value: n }, t(`t.unit.${n}`)))); s.value = names[i === 0 ? 0 : 1]; }); calc(); }
    function calc() {
      const v = Number(val.value), a = from.value, b = to.value; if (val.value === '' || isNaN(v)) { out.textContent = '—'; return; }
      const r = cat === 'Temperature' ? temp(v, a, b) : (v * U[cat].units[a]) / U[cat].units[b];
      out.textContent = `${formatNumber(v)} ${t(`t.unit.${a}`)} = ${formatNumber(Number(r.toPrecision(8)), { maximumFractionDigits: 8 })} ${t(`t.unit.${b}`)}`;
    }
    root.append(h('div', { class: 'panel controls' }, h('label', {}, t('t.unit.cat'), catSel), h('label', {}, t('t.unit.val'), val), h('label', {}, t('t.unit.from'), from), h('label', {}, t('t.unit.to'), to)), out); fill();
  },
};
