import type { Tool } from '../types';
import { h, clear, copyText, download } from '../ui';
import { analyzePassword, decodePemCertificate, scanAndRedactSecrets } from '../crypto-engines';
import { t, formatNumber } from '../i18n';

function fmtCrackTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds > 3.15e16) return '> 1B years';
  if (seconds < 1) return '< 1s';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h`;
  if (seconds < 31_536_000) return `${Math.round(seconds / 86400)}d`;
  const yrs = seconds / 31_536_000;
  return yrs > 1e6 ? `${(yrs / 1e6).toFixed(1)}M yrs` : `${yrs.toFixed(1)} yrs`;
}

export const passwordChecker: Tool = {
  id: 'password-checker',
  name: 'Password Strength Checker',
  description: 'Audit password strength, common pattern warnings, and estimated offline/online crack times locally.',
  category: 'Security',
  keywords: ['password', 'strength', 'checker', 'audit', 'crack time', 'security'],
  icon: '🛡️',
  mount(root) {
    let show = false;
    const pwIn = h('input', { type: 'password', class: 'field', autocomplete: 'off', placeholder: t('t.pwChk.ph'), onInput: check });
    const toggleBtn = h('button', { class: 'btn ghost', onClick: () => { show = !show; pwIn.type = show ? 'text' : 'password'; toggleBtn.textContent = show ? t('t.pwChk.hide') : t('t.pwChk.show'); } }, t('t.pwChk.show'));
    const bar = h('div', { class: 'meter' }, h('i'));
    const badge = h('div', { class: 'status', role: 'status' });
    const res = h('div', { class: 'results' });

    root.append(
      h('div', { class: 'panel row' }, pwIn, toggleBtn),
      bar,
      badge,
      res,
    );

    function check() {
      clear(res);
      const a = analyzePassword(pwIn.value);
      (bar.firstChild as HTMLElement).style.width = `${(a.score / 4) * 100}%`;
      if (!pwIn.value) {
        badge.className = 'status';
        badge.textContent = '';
        return;
      }
      badge.className = a.score >= 3 ? 'status ok' : a.score <= 1 ? 'status bad' : 'status';
      badge.textContent = `${t(`t.pwChk.${a.rating}`)} · ${a.effectiveBits.toFixed(1)} bits`;

      const rows: [string, string][] = [
        [t('t.pwChk.classes'), [a.hasLower && 'a-z', a.hasUpper && 'A-Z', a.hasDigit && '0-9', a.hasSymbol && '!@#'].filter(Boolean).join(' · ') || '—'],
        [t('t.pwChk.online'), fmtCrackTime(a.crackOnlineSeconds)],
        [t('t.pwChk.slowHash'), fmtCrackTime(a.crackOfflineSlowSeconds)],
        [t('t.pwChk.fastGpu'), fmtCrackTime(a.crackOfflineFastSeconds)],
      ];
      rows.forEach(([k, v]) => res.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, k), h('div', { class: 'item-meta' }, v))));
      for (const w of a.warnings) {
        res.append(h('div', { class: 'item' }, h('div', { class: 'err' }, w)));
      }
    }
    check();
  },
};

export const passwordEntropy: Tool = {
  id: 'password-entropy',
  name: 'Password Entropy Calculator',
  description: 'Calculate exact charset pool size, combinatorial entropy bits, and Shannon information entropy.',
  category: 'Security',
  keywords: ['entropy', 'bits', 'shannon', 'charset', 'password', 'cryptography', 'math'],
  icon: '📐',
  mount(root) {
    const pwIn = h('input', { type: 'text', class: 'field code', autocomplete: 'off', placeholder: t('t.pwEnt.ph'), onInput: calc });
    const res = h('div', { class: 'results' });
    root.append(h('div', { class: 'panel controls' }, h('label', {}, t('t.pwEnt.sample'), pwIn)), res);

    function calc() {
      clear(res);
      const a = analyzePassword(pwIn.value);
      const fmt = (n: number) => formatNumber(n, { maximumFractionDigits: 2 });
      const rows: [string, string][] = [
        [t('t.pwEnt.length'), formatNumber(a.length)],
        [t('t.pwEnt.unique'), formatNumber(a.uniqueChars)],
        [t('t.pwEnt.pool'), formatNumber(a.poolSize)],
        [t('t.pwEnt.combBits'), `${fmt(a.combinatorialBits)} bits`],
        [t('t.pwEnt.shannonBits'), `${fmt(a.shannonBits)} bits`],
        [t('t.pwEnt.effective'), `${fmt(a.effectiveBits)} bits`],
      ];
      rows.forEach(([k, v]) => res.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, k), h('div', { class: 'item-meta' }, v))));
    }
    calc();
  },
};

export const tokenGenerator: Tool = {
  id: 'token-generator',
  name: 'Secure Random Token Generator',
  description: 'Generate CSPRNG API keys, hex strings, Base64URL tokens, and custom-charset secrets.',
  category: 'Security',
  keywords: ['token', 'api key', 'secret', 'random', 'csprng', 'hex', 'base64url'],
  icon: '🎟️',
  mount(root) {
    const fmtSel = h('select', { onChange: gen },
      h('option', { value: 'b64url' }, 'Base64URL'),
      h('option', { value: 'hex' }, 'Hex (0-9a-f)'),
      h('option', { value: 'alnum' }, 'Alphanumeric'),
      h('option', { value: 'prefix' }, 'API Key (pk_live_...)'),
    );
    const bytesIn = h('input', { type: 'number', class: 'field', min: '8', max: '128', value: '32', onInput: gen });
    const countIn = h('input', { type: 'number', class: 'field', min: '1', max: '50', value: '5', onInput: gen });
    const out = h('textarea', { class: 'code', style: 'min-height:20vh', readonly: true });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      h('div', { class: 'panel controls' },
        h('label', {}, t('c.format'), fmtSel),
        h('label', {}, t('t.tok.bytes'), bytesIn),
        h('label', {}, t('t.tok.count'), countIn),
      ),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', onClick: gen }, t('c.regenerate')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copyAll')),
        h('button', { class: 'btn ghost', onClick: () => out.value && download(new Blob([out.value], { type: 'text/plain' }), 'tokens.txt') }, t('c.download')),
      ),
      out,
      status,
    );

    function makeOne(byteLen: number, fmt: string): string {
      const buf = new Uint8Array(byteLen);
      crypto.getRandomValues(buf);
      if (fmt === 'hex') return Array.from(buf).map((b) => b.toString(16).padStart(2, '0')).join('');
      if (fmt === 'alnum') {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        return Array.from(buf).map((b) => chars[b % chars.length]).join('');
      }
      let bin = '';
      for (const b of buf) bin += String.fromCharCode(b);
      const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      return fmt === 'prefix' ? `pk_live_${b64}` : b64;
    }

    function gen() {
      const nBytes = Math.max(8, Math.min(128, Math.round(Number(bytesIn.value) || 32)));
      const nCount = Math.max(1, Math.min(50, Math.round(Number(countIn.value) || 5)));
      const fmt = fmtSel.value;
      const list = Array.from({ length: nCount }, () => makeOne(nBytes, fmt));
      out.value = list.join('\n');
      status.className = 'status ok';
      status.textContent = `${formatNumber(nCount)} × ${formatNumber(nBytes * 8)} bits entropy`;
    }
    gen();
  },
};

export const certDecoder: Tool = {
  id: 'cert-decoder',
  name: 'Certificate Decoder',
  description: 'Parse X.509 PEM SSL/TLS certificates locally to inspect Subject, Issuer, SANs, and expiry.',
  category: 'Security',
  keywords: ['certificate', 'x509', 'ssl', 'tls', 'pem', 'asn1', 'decode', 'san'],
  icon: '📜',
  mount(root) {
    const inp = h('textarea', {
      class: 'code',
      style: 'min-height:18vh',
      spellcheck: 'false',
      placeholder: '-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----',
      onInput: decode,
    });
    const res = h('div', { class: 'results' });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      inp,
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: () => void decode() }, t('t.cert.decode')),
        h('button', { class: 'btn ghost', onClick: () => { inp.value = ''; clear(res); status.textContent = ''; } }, t('c.clear')),
      ),
      status,
      res,
    );

    async function sha256Hex(bytes: Uint8Array): Promise<string> {
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource));
      return Array.from(digest).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
    }

    async function decode() {
      clear(res);
      if (!inp.value.trim()) { status.className = 'status'; status.textContent = ''; return; }
      try {
        const cert = decodePemCertificate(inp.value);
        const fp = await sha256Hex(cert.derBytes);
        status.className = cert.isExpired ? 'status bad' : 'status ok';
        status.textContent = cert.isExpired ? t('t.cert.expired') : t('t.cert.valid');
        const rows: [string, string][] = [
          [t('t.cert.subject'), cert.subject || '—'],
          [t('t.cert.issuer'), cert.issuer || '—'],
          [t('t.cert.version'), `v${cert.version}`],
          [t('t.cert.serial'), cert.serialHex || '—'],
          [t('t.cert.sigAlg'), cert.signatureAlgorithm],
          [t('t.cert.pubKey'), `${cert.publicKeyAlgorithm} (${cert.publicKeyBits} bits)`],
          [t('t.cert.notBefore'), cert.notBefore || '—'],
          [t('t.cert.notAfter'), cert.notAfter || '—'],
          ['SANs', cert.sans.length ? cert.sans.join(', ') : '—'],
          ['SHA-256 Fingerprint', fp],
        ];
        rows.forEach(([k, v]) => res.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, k), h('div', { class: 'item-meta code' }, v))));
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      }
    }
  },
};

export const secretScanner: Tool = {
  id: 'secret-scanner',
  name: 'Secret & PII Scrubber',
  description: 'Detect and redact API keys, JWTs, AWS tokens, private keys, emails, and IPs from text before sharing.',
  category: 'Security',
  keywords: ['secret', 'pii', 'redact', 'scrub', 'api key', 'token', 'logs', 'privacy'],
  icon: '🕵️',
  mount(root) {
    const inp = h('textarea', {
      class: 'code',
      style: 'min-height:18vh',
      spellcheck: 'false',
      placeholder: t('t.scrub.ph'),
      onInput: scan,
    });
    const out = h('textarea', { class: 'code', style: 'min-height:18vh', readonly: true });
    const findingsEl = h('div', { class: 'results' });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      inp,
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: scan }, t('t.scrub.run')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
        h('button', { class: 'btn ghost', onClick: () => { inp.value = ''; out.value = ''; clear(findingsEl); status.textContent = ''; } }, t('c.clear')),
      ),
      out,
      status,
      findingsEl,
    );

    function scan() {
      clear(findingsEl);
      if (!inp.value) { out.value = ''; status.textContent = ''; return; }
      const { redacted, findings } = scanAndRedactSecrets(inp.value);
      out.value = redacted;
      status.className = findings.length ? 'status ok' : 'status';
      status.textContent = t('t.scrub.found', { count: findings.length });
      for (const f of findings) {
        findingsEl.append(h('div', { class: 'item' }, h('div', { class: 'item-name' }, f.kind), h('div', { class: 'item-meta code' }, f.preview)));
      }
    }
  },
};
