import type { Tool } from '../types';
import { h, clear, dropzone, copyText, download } from '../ui';
import { encodeQr } from '../qr';
import { sha3Hex, base32Decode, base32Encode, generateTotpCode, type Sha3Variant } from '../crypto-engines';
import { t, formatNumber } from '../i18n';

export const hmacGenerator: Tool = {
  id: 'hmac-generator',
  name: 'HMAC Generator',
  description: 'Compute and verify cryptographic HMAC signatures (SHA-256, SHA-384, SHA-512, SHA-1) locally.',
  category: 'Security',
  keywords: ['hmac', 'signature', 'sha256', 'sha512', 'mac', 'auth', 'webhook'],
  icon: '🔏',
  mount(root) {
    const algSel = h('select', { onChange: () => void run() },
      h('option', { value: 'SHA-256', selected: true }, 'HMAC-SHA256'),
      h('option', { value: 'SHA-384' }, 'HMAC-SHA384'),
      h('option', { value: 'SHA-512' }, 'HMAC-SHA512'),
      h('option', { value: 'SHA-1' }, 'HMAC-SHA1'),
    );
    const fmtSel = h('select', { onChange: () => void run() },
      h('option', { value: 'hex' }, 'Hex'),
      h('option', { value: 'base64' }, 'Base64'),
    );
    const keyIn = h('input', { type: 'text', class: 'field code', value: 'webhook-secret-key', onInput: () => void run() });
    const msgIn = h('textarea', { class: 'code', style: 'min-height:14vh', value: '{"event":"invoice.paid"}', onInput: () => void run() });
    const out = h('textarea', { class: 'code', style: 'min-height:10vh', readonly: true });
    const verifyIn = h('input', { type: 'text', class: 'field code', placeholder: t('t.hmac.verifyPh'), onInput: () => void run() });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.jwtGen.alg'), algSel),
        h('label', {}, t('c.format'), fmtSel),
        h('label', {}, t('t.jwtGen.secret'), keyIn),
      ),
      msgIn,
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: () => void run() }, t('t.hmac.compute')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
      ),
      out,
      h('div', { class: 'panel controls', style: 'margin-top:.6rem' },
        h('label', {}, t('t.hmac.verifyLabel'), verifyIn),
      ),
      status,
    );

    async function run() {
      if (!keyIn.value) { out.value = ''; status.className = 'status bad'; status.textContent = t('t.jwtGen.needSecret'); return; }
      try {
        const enc = new TextEncoder();
        const key = await crypto.subtle.importKey('raw', enc.encode(keyIn.value), { name: 'HMAC', hash: algSel.value }, false, ['sign']);
        const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(msgIn.value)));
        const hex = Array.from(sig).map((b) => b.toString(16).padStart(2, '0')).join('');
        let bin = '';
        for (const b of sig) bin += String.fromCharCode(b);
        const b64 = btoa(bin);
        out.value = fmtSel.value === 'base64' ? b64 : hex;

        const target = verifyIn.value.trim();
        if (target) {
          const match = target.toLowerCase() === hex || target === b64;
          status.className = match ? 'status ok' : 'status bad';
          status.textContent = match ? t('t.hmac.match') : t('t.hmac.mismatch');
        } else {
          status.className = 'status ok';
          status.textContent = t('c.done');
        }
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      }
    }
    void run();
  },
};

export const sha3Generator: Tool = {
  id: 'sha3-generator',
  name: 'SHA-3 Hash Generator',
  description: 'Compute FIPS-202 SHA3-224, SHA3-256, SHA3-384, SHA3-512, and Keccak-256 digests for text or files.',
  category: 'Security',
  keywords: ['sha3', 'keccak', 'keccak256', 'hash', 'digest', 'fips 202', 'checksum'],
  icon: '🧮',
  mount(root) {
    let curBytes = new TextEncoder().encode('PocketKit');
    const inp = h('textarea', {
      class: 'code',
      style: 'min-height:14vh',
      value: 'PocketKit',
      onInput: () => { curBytes = new TextEncoder().encode(inp.value); render(); },
    });
    const res = h('div', { class: 'results' });
    const status = h('div', { class: 'status', role: 'status' });
    const VARIANTS: Sha3Variant[] = ['SHA3-224', 'SHA3-256', 'SHA3-384', 'SHA3-512', 'Keccak-256'];

    root.append(
      inp,
      dropzone({
        accept: '*/*',
        multiple: false,
        title: t('t.sha3.dropTitle'),
        onFiles: (files) => void files[0].arrayBuffer().then((ab) => {
          curBytes = new Uint8Array(ab);
          status.textContent = `${files[0].name} · ${formatNumber(curBytes.length)} bytes`;
          render();
        }),
      }),
      res,
      status,
    );

    function render() {
      clear(res);
      for (const v of VARIANTS) {
        const digest = sha3Hex(curBytes, v);
        res.append(
          h('div', { class: 'item' },
            h('div', { class: 'item-name' }, v),
            h('div', { class: 'item-meta code', style: 'word-break:break-all' }, digest),
            h('button', { class: 'btn small', onClick: () => void copyText(digest, status) }, t('c.copy')),
          ),
        );
      }
    }
    render();
  },
};

export const aesCrypto: Tool = {
  id: 'aes-crypto',
  name: 'AES Encrypt / Decrypt',
  description: 'Encrypt or decrypt text with AES-256-GCM authenticated encryption derived via PBKDF2-SHA256.',
  category: 'Security',
  keywords: ['aes', 'aes-gcm', 'encrypt', 'decrypt', 'password', 'cipher', 'pbkdf2'],
  icon: '🔐',
  mount(root) {
    const pwIn = h('input', { type: 'password', class: 'field', autocomplete: 'off', placeholder: t('t.aes.pwPh') });
    const inp = h('textarea', { class: 'code', style: 'min-height:16vh', spellcheck: 'false', placeholder: t('t.aes.inputPh') });
    const out = h('textarea', { class: 'code', style: 'min-height:16vh', readonly: true, placeholder: t('c.result') });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      h('div', { class: 'panel controls' }, h('label', {}, t('t.pdfProt.password'), pwIn)),
      inp,
      h('div', { class: 'toolbar', style: 'margin:.6rem 0' },
        h('button', { class: 'btn primary', onClick: () => void encrypt() }, t('t.aes.encrypt')),
        h('button', { class: 'btn', onClick: () => void decrypt() }, t('t.aes.decrypt')),
        h('button', { class: 'btn', onClick: () => out.value && void copyText(out.value, status) }, t('c.copy')),
        h('button', { class: 'btn ghost', onClick: () => { inp.value = ''; out.value = ''; status.textContent = ''; } }, t('c.clear')),
      ),
      out,
      status,
    );

    async function deriveKey(password: string, salt: Uint8Array, usage: KeyUsage[]): Promise<CryptoKey> {
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations: 100_000, hash: 'SHA-256' },
        base,
        { name: 'AES-GCM', length: 256 },
        false,
        usage,
      );
    }

    async function encrypt() {
      if (!pwIn.value) { status.className = 'status bad'; status.textContent = t('t.aes.needPw'); return; }
      try {
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const key = await deriveKey(pwIn.value, salt, ['encrypt']);
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(inp.value)));
        const packed = new Uint8Array(salt.length + iv.length + ct.length);
        packed.set(salt, 0);
        packed.set(iv, 16);
        packed.set(ct, 28);
        let bin = '';
        for (const b of packed) bin += String.fromCharCode(b);
        out.value = `PKAES1:${btoa(bin)}`;
        status.className = 'status ok';
        status.textContent = t('c.done');
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      }
    }

    async function decrypt() {
      if (!pwIn.value) { status.className = 'status bad'; status.textContent = t('t.aes.needPw'); return; }
      try {
        const raw = inp.value.trim().replace(/^PKAES1:/, '');
        const bin = atob(raw);
        const packed = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) packed[i] = bin.charCodeAt(i);
        if (packed.length < 29) throw new Error(t('t.aes.badPayload'));
        const salt = packed.subarray(0, 16);
        const iv = packed.subarray(16, 28);
        const ct = packed.subarray(28);
        const key = await deriveKey(pwIn.value, salt, ['decrypt']);
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
        out.value = new TextDecoder().decode(plain);
        status.className = 'status ok';
        status.textContent = t('c.done');
      } catch {
        out.value = '';
        status.className = 'status bad';
        status.textContent = t('t.aes.decryptFail');
      }
    }
  },
};

function toPem(label: string, der: ArrayBuffer): string {
  const bytes = new Uint8Array(der);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  const b64 = btoa(bin).match(/.{1,64}/g)?.join('\n') ?? '';
  return `-----BEGIN ${label}-----\n${b64}\n-----END ${label}-----`;
}

export const rsaKeygen: Tool = {
  id: 'rsa-keygen',
  name: 'RSA Key Pair Generator',
  description: 'Generate 2048, 3072, or 4096-bit RSA public/private PEM key pairs locally using Web Crypto.',
  category: 'Security',
  keywords: ['rsa', 'key pair', 'pem', 'public key', 'private key', 'spki', 'pkcs8'],
  icon: '🗝️',
  mount(root) {
    const bitsSel = h('select', {},
      h('option', { value: '2048', selected: true }, '2048 bits (Fast, standard)'),
      h('option', { value: '3072' }, '3072 bits (Strong)'),
      h('option', { value: '4096' }, '4096 bits (Maximum)'),
    );
    const pubOut = h('textarea', { class: 'code', style: 'min-height:18vh', readonly: true });
    const privOut = h('textarea', { class: 'code', style: 'min-height:18vh', readonly: true });
    const status = h('div', { class: 'status', role: 'status' });

    root.append(
      h('div', { class: 'panel row' },
        h('label', {}, t('t.rsa.size'), bitsSel),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn primary', onClick: () => void generate() }, t('t.rsa.generate')),
      ),
      h('div', { class: 'two' },
        h('div', {},
          h('div', { class: 'row' }, h('h2', {}, t('t.rsa.public')), h('span', { class: 'spacer' }),
            h('button', { class: 'btn small', onClick: () => pubOut.value && void copyText(pubOut.value, status) }, t('c.copy')),
            h('button', { class: 'btn small ghost', onClick: () => pubOut.value && download(new Blob([pubOut.value], { type: 'application/x-pem-file' }), 'public.pem') }, '.pem'),
          ),
          pubOut,
        ),
        h('div', {},
          h('div', { class: 'row' }, h('h2', {}, t('t.rsa.private')), h('span', { class: 'spacer' }),
            h('button', { class: 'btn small', onClick: () => privOut.value && void copyText(privOut.value, status) }, t('c.copy')),
            h('button', { class: 'btn small ghost', onClick: () => privOut.value && download(new Blob([privOut.value], { type: 'application/x-pem-file' }), 'private.pem') }, '.pem'),
          ),
          privOut,
        ),
      ),
      status,
    );

    async function generate() {
      const modLen = Number(bitsSel.value) || 2048;
      status.className = 'status';
      status.textContent = t('c.working');
      try {
        const pair = await crypto.subtle.generateKey(
          { name: 'RSA-OAEP', modulusLength: modLen, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
          true,
          ['encrypt', 'decrypt'],
        );
        pubOut.value = toPem('PUBLIC KEY', await crypto.subtle.exportKey('spki', pair.publicKey));
        privOut.value = toPem('PRIVATE KEY', await crypto.subtle.exportKey('pkcs8', pair.privateKey));
        status.className = 'status ok';
        status.textContent = `${t('c.done')} · RSA-${modLen}`;
      } catch (err) {
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      }
    }
    void generate();
  },
};

export const totpAuthenticator: Tool = {
  id: 'totp-authenticator',
  name: 'TOTP Authenticator',
  description: 'Generate RFC 6238 2FA verification codes from any Base32 secret with live timer & QR preview.',
  category: 'Security',
  keywords: ['totp', '2fa', 'authenticator', 'otp', 'mfa', 'base32', 'qr'],
  icon: '📲',
  mount(root) {
    const secretIn = h('input', { type: 'text', class: 'field code', value: 'JBSWY3DPEHPK3PXP', onInput: () => void tick(true) });
    const periodIn = h('input', { type: 'number', class: 'field', min: '10', max: '120', value: '30', onInput: () => void tick(true) });
    const digitsSel = h('select', { onChange: () => void tick(true) },
      h('option', { value: '6', selected: true }, '6 digits'),
      h('option', { value: '8' }, '8 digits'),
    );
    const codeBox = h('div', { style: 'font-size:2.4rem;font-weight:800;letter-spacing:0.14em;font-family:var(--mono);text-align:center' }, '------');
    const timerMeta = h('div', { class: 'muted', style: 'text-align:center' });
    const bar = h('div', { class: 'meter' }, h('i'));
    const qrCanvas = h('canvas', { width: '140', height: '140', style: 'display:block;margin:.6rem auto 0;border-radius:6px' });
    const status = h('div', { class: 'status', role: 'status' });

    const randSecret = () => {
      const rnd = crypto.getRandomValues(new Uint8Array(20));
      secretIn.value = base32Encode(rnd);
      void tick(true);
    };

    root.append(
      h('div', { class: 'panel controls' },
        h('label', {}, t('t.totp.secret'), secretIn),
        h('label', {}, t('t.totp.period'), periodIn),
        h('label', {}, t('t.totp.digits'), digitsSel),
      ),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onClick: randSecret }, t('t.totp.newSecret')),
        h('button', { class: 'btn primary', onClick: () => void copyText(codeBox.textContent ?? '', status) }, t('c.copy')),
      ),
      h('div', { class: 'panel', style: 'margin-top:.6rem' }, codeBox, bar, timerMeta, qrCanvas),
      status,
    );

    function drawQrUri(secretClean: string, period: number, digits: number) {
      try {
        const uri = `otpauth://totp/PocketKit:demo?secret=${secretClean}&issuer=PocketKit&period=${period}&digits=${digits}`;
        const qr = encodeQr(uri, 'M');
        const ctx = qrCanvas.getContext('2d');
        if (!ctx) return;
        const size = qrCanvas.width;
        const cell = size / (qr.size + 4);
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = '#111';
        for (let y = 0; y < qr.size; y++) {
          for (let x = 0; x < qr.size; x++) {
            if (qr.modules[y][x]) ctx.fillRect((x + 2) * cell, (y + 2) * cell, Math.ceil(cell), Math.ceil(cell));
          }
        }
      } catch { /* ignore QR overflow */ }
    }

    async function tick(drawQr = false) {
      const period = Math.max(10, Math.min(120, Number(periodIn.value) || 30));
      const digits = Number(digitsSel.value) === 8 ? 8 : 6;
      try {
        const rawBytes = base32Decode(secretIn.value);
        const now = Date.now();
        const rem = period - (Math.floor(now / 1000) % period);
        const code = await generateTotpCode(rawBytes, now, period, digits, 'SHA-1');
        codeBox.textContent = code;
        timerMeta.textContent = t('t.totp.expiresIn', { sec: rem });
        (bar.firstChild as HTMLElement).style.width = `${(rem / period) * 100}%`;
        status.textContent = '';
        if (drawQr) drawQrUri(secretIn.value.toUpperCase().replace(/[^A-Z2-7]/g, ''), period, digits);
      } catch (err) {
        codeBox.textContent = '------';
        timerMeta.textContent = '';
        status.className = 'status bad';
        status.textContent = err instanceof Error ? err.message : t('c.failed');
      }
    }

    void tick(true);
    const id = window.setInterval(() => void tick(false), 1000);
    return () => window.clearInterval(id);
  },
};
