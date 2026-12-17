import type { Tool } from '../types';
import { h, clear } from '../ui';
import { t as tr, formatDate } from '../i18n';

const part = (s: string) => { const c = s.replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(c.padEnd(Math.ceil(c.length / 4) * 4, '=')), (ch) => ch.charCodeAt(0)))); };

export const jwtDecoder: Tool = {
  id: 'jwt-decoder', name: 'JWT Decoder', description: 'Read the header and payload of a JSON Web Token. Signature is not verified.', category: 'Developer',
  keywords: ['jwt', 'token', 'decode', 'bearer', 'auth', 'claims', 'json web token'], icon: '🎫',
  mount(root) {
    const out = h('div', {}), status = h('div', { class: 'status', role: 'status' });
    root.append(h('textarea', { class: 'code', style: 'min-height:18vh', spellcheck: 'false', placeholder: tr('t.jwt.ph'), onInput: (e: Event) => run((e.target as HTMLTextAreaElement).value.trim()) }), status, out,
      h('p', { class: 'fine' }, tr('t.jwt.note')));
    function run(tok: string) {
      clear(out); status.textContent = ''; if (!tok) return;
      try {
        const p = tok.replace(/^Bearer\s+/i, '').split('.'); if (p.length !== 3) throw new Error(tr('t.jwt.threeParts'));
        const head = part(p[0]), body = part(p[1]);
        for (const [title, v] of [[tr('t.jwt.header'), head], [tr('t.jwt.payload'), body]] as const) out.append(h('div', { class: 'panel' }, h('h2', {}, title), h('div', { class: 'out' }, JSON.stringify(v, null, 2))));
        const when = (k: string, l: string) => (typeof body[k] === 'number' ? `${l}: ${formatDate(body[k] * 1000)}` : '');
        const info = [when('iat', tr('t.jwt.issued')), when('exp', tr('t.jwt.expires')), when('nbf', tr('t.jwt.notBefore'))].filter(Boolean);
        if (typeof body.exp === 'number') { const gone = body.exp * 1000 < Date.now(); status.className = gone ? 'status bad' : 'status ok'; status.textContent = (gone ? tr('t.jwt.expired') : tr('t.jwt.notExpired')) + info.join(' · '); }
        else { status.className = 'status'; status.textContent = info.join(' · ') || tr('t.jwt.noClaims'); }
      } catch (e) { status.className = 'status bad'; status.textContent = e instanceof Error && e.message === tr('t.jwt.threeParts') ? e.message : tr('t.jwt.badToken'); }
    }
  },
};
