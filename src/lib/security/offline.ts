import crypto from 'node:crypto';
import net from 'node:net';
import { computeByteStats, detectMagicSignature } from '../digitalisation';

export type OfflineOp = 'hash' | 'encode' | 'jwt' | 'urlparse' | 'xor' | 'rot13' | 'entropy';

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;
  if (parts[0] === 10) return true;
  if (parts[0] === 127) return true;
  if (parts[0] === 169 && parts[1] === 254) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  return false;
}

function printableRatio(buf: Buffer): number {
  let ok = 0;
  for (const byte of buf) {
    if ((byte >= 32 && byte <= 126) || byte === 9 || byte === 10 || byte === 13) ok++;
  }
  return buf.length ? ok / buf.length : 0;
}

export function runOfflineLab(op: OfflineOp, input: string, options?: Record<string, string>): Record<string, unknown> {
  switch (op) {
    case 'hash': {
      return {
        badge: 'REAL',
        md5: crypto.createHash('md5').update(input).digest('hex'),
        sha1: crypto.createHash('sha1').update(input).digest('hex'),
        sha256: crypto.createHash('sha256').update(input).digest('hex'),
        sha512: crypto.createHash('sha512').update(input).digest('hex'),
      };
    }

    case 'encode': {
      const mode = options?.mode || 'encode';
      if (mode === 'decode') {
        let base64Decoded = '';
        let hexDecoded = '';
        let urlDecoded = '';
        try {
          base64Decoded = Buffer.from(input.trim(), 'base64').toString('utf8');
        } catch {
          base64Decoded = '[invalid base64]';
        }
        try {
          hexDecoded = Buffer.from(input.trim().replace(/\s+/g, ''), 'hex').toString('utf8');
        } catch {
          hexDecoded = '[invalid hex]';
        }
        try {
          urlDecoded = decodeURIComponent(input);
        } catch {
          urlDecoded = '[invalid URL encoding]';
        }
        return { badge: 'REAL', mode: 'decode', base64Decoded, hexDecoded, urlDecoded };
      }

      return {
        badge: 'REAL',
        mode: 'encode',
        base64: Buffer.from(input, 'utf8').toString('base64'),
        hex: Buffer.from(input, 'utf8').toString('hex'),
        url: encodeURIComponent(input),
      };
    }

    case 'jwt': {
      const parts = input.trim().split('.');
      if (parts.length < 2) {
        return { badge: 'REAL', error: 'Invalid JWT structure (expected header.payload[.signature]).' };
      }
      try {
        const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as Record<string, unknown>;
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<string, unknown>;
        const flags: string[] = [];
        const alg = String(header.alg || '');
        if (!alg || alg.toLowerCase() === 'none') flags.push('CRITICAL: alg=none (unsigned token)');
        if (alg === 'HS256') flags.push('INFO: symmetric HMAC (HS256) — verify secret strength');
        if (!parts[2]) flags.push('WARNING: missing signature segment');
        const nowSec = Math.floor(Date.now() / 1000);
        if (typeof payload.exp === 'number' && payload.exp < nowSec) {
          flags.push(`EXPIRED: exp (${payload.exp}) is in the past`);
        }
        if (typeof payload.nbf === 'number' && payload.nbf > nowSec) {
          flags.push(`NOT_YET_VALID: nbf (${payload.nbf}) is in the future`);
        }
        return { badge: 'REAL', header, payload, hasSignature: Boolean(parts[2]), flags };
      } catch (err) {
        return {
          badge: 'REAL',
          error: err instanceof Error ? err.message : 'Failed to decode JWT segments.',
        };
      }
    }

    case 'urlparse': {
      try {
        const u = new URL(input.trim());
        const host = u.hostname;
        const warnings: string[] = [];

        if (/^\d+$/.test(host)) {
          const dec = Number(host);
          if (dec >= 0 && dec <= 0xffffffff) {
            const dotted = [(dec >>> 24) & 255, (dec >>> 16) & 255, (dec >>> 8) & 255, dec & 255].join('.');
            warnings.push(`Decimal IP obfuscation detected -> ${dotted}`);
            if (isPrivateIpv4(dotted)) warnings.push(`SSRF risk: resolves to private IPv4 (${dotted})`);
          }
        } else if (net.isIPv4(host) && isPrivateIpv4(host)) {
          warnings.push(`SSRF risk: private/loopback IPv4 (${host})`);
        } else if (host === 'localhost' || host === '::1') {
          warnings.push('SSRF risk: loopback hostname');
        }

        if (u.username || u.password) {
          warnings.push('Embedded credentials in URL userinfo');
        }

        return {
          badge: 'REAL',
          protocol: u.protocol,
          hostname: u.hostname,
          port: u.port || '(default)',
          pathname: u.pathname,
          query: Object.fromEntries(u.searchParams.entries()),
          warnings,
        };
      } catch {
        return { badge: 'REAL', error: 'Invalid URL' };
      }
    }

    case 'xor': {
      const cleanHex = input.trim().replace(/^0x/i, '').replace(/\s+/g, '');
      const rawBuf = /^[0-9a-fA-F]+$/.test(cleanHex) && cleanHex.length % 2 === 0
        ? Buffer.from(cleanHex, 'hex')
        : Buffer.from(input, 'utf8');

      const candidates: Array<{ keyHex: string; score: number; preview: string }> = [];
      for (let key = 1; key < 256; key++) {
        const out = Buffer.alloc(rawBuf.length);
        for (let i = 0; i < rawBuf.length; i++) out[i] = rawBuf[i] ^ key;
        const score = Number(printableRatio(out).toFixed(3));
        if (score >= 0.8) {
          candidates.push({
            keyHex: `0x${key.toString(16).padStart(2, '0')}`,
            score,
            preview: out.toString('utf8').slice(0, 140),
          });
        }
      }
      candidates.sort((a, b) => b.score - a.score);
      return { badge: 'REAL', topCandidates: candidates.slice(0, 8) };
    }

    case 'rot13': {
      const rot13 = input.replace(/[a-zA-Z]/g, (c) => {
        const base = c <= 'Z' ? 65 : 97;
        return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
      });
      const atbash = input.replace(/[a-zA-Z]/g, (c) => {
        const base = c <= 'Z' ? 65 : 97;
        return String.fromCharCode(base + (25 - (c.charCodeAt(0) - base)));
      });
      return { badge: 'REAL', rot13, atbash };
    }

    case 'entropy': {
      const cleanHex = input.trim().replace(/^0x/i, '').replace(/\s+/g, '');
      const buf = /^[0-9a-fA-F]+$/.test(cleanHex) && cleanHex.length >= 4 && cleanHex.length % 2 === 0
        ? Buffer.from(cleanHex, 'hex')
        : Buffer.from(input, 'utf8');
      const { entropy, histogram } = computeByteStats(buf);
      const magicSignature = detectMagicSignature(buf);
      return {
        badge: 'REAL',
        byteLength: buf.length,
        entropyBitsPerByte: entropy,
        classification:
          entropy >= 7.2
            ? 'High entropy (encrypted, compressed, or random)'
            : entropy >= 4.5
            ? 'Medium entropy (structured binary or mixed code)'
            : 'Low entropy (plain text or repetitive data)',
        magicSignature,
        printableRatio: Number(printableRatio(buf).toFixed(4)),
        histogram,
        sha256: crypto.createHash('sha256').update(buf).digest('hex'),
      };
    }
  }
}
