import { describe, expect, it } from 'vitest';
import { checkScope, createRoeScope, deleteRoeScope } from '../src/lib/security/roe';
import { runSecurityConnector, SECURITY_CONNECTORS } from '../src/lib/security/connectors';
import { runOfflineLab } from '../src/lib/security/offline';

describe('Security ROE Gate, Connectors & Offline Lab Suite', () => {
  it('fails closed when no active ROE scope covers target', async () => {
    const probe = checkScope('unscoped-target.invalid');
    expect(probe.inScope).toBe(false);

    const res = await runSecurityConnector('nmap', { target: 'unscoped-target.invalid' });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/^ROE_REFUSAL:/);
  });

  it('validates CIDR, wildcard, and time window on ROE scopes and carries REAL/SIMULATED badges', async () => {
    const scope = createRoeScope({
      targets: ['*.lab.local', '10.20.0.0/24'],
      windowStart: new Date(Date.now() - 60_000).toISOString(),
      windowEnd: new Date(Date.now() + 3600_000).toISOString(),
      authorizationRef: 'AUTH-TEST-99',
    });

    expect(checkScope('api.lab.local').inScope).toBe(true);
    expect(checkScope('10.20.0.42').inScope).toBe(true);
    expect(checkScope('10.21.0.42').inScope).toBe(false);

    for (const conn of SECURITY_CONNECTORS) {
      const out = await runSecurityConnector(conn.name, { target: 'api.lab.local' });
      expect(out.ok).toBe(true);
      expect(['REAL', 'SIMULATED']).toContain(out.badge);
    }

    expect(deleteRoeScope(scope.id)).toBe(true);
  });

  it('runs all Offline Lab operations with REAL badge', () => {
    const hashRes = runOfflineLab('hash', 'aura');
    expect(hashRes.badge).toBe('REAL');
    expect(typeof hashRes.sha256).toBe('string');

    const encRes = runOfflineLab('encode', 'aura', { mode: 'encode' });
    expect(encRes.base64).toBe('YXVyYQ==');

    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: '1', exp: 1000 })).toString('base64url');
    const jwtRes = runOfflineLab('jwt', `${header}.${payload}.`);
    expect((jwtRes.flags as string[]).some((f) => f.includes('alg=none'))).toBe(true);

    const urlRes = runOfflineLab('urlparse', 'http://2130706433/admin');
    expect((urlRes.warnings as string[]).some((w) => w.includes('127.0.0.1'))).toBe(true);

    const plain = 'Authorized Engagement Token: AURA-2026!\n';
    const cipherHex = Buffer.from(
      Buffer.from(plain, 'utf8').map((b) => b ^ 0x2a)
    ).toString('hex');
    const xorRes = runOfflineLab('xor', cipherHex);
    const candidates = xorRes.topCandidates as Array<{ keyHex: string; preview: string }>;
    expect(candidates.some((c) => c.keyHex === '0x2a' && c.preview.includes('AURA-2026'))).toBe(true);

    const rotRes = runOfflineLab('rot13', 'Aura');
    expect(rotRes.rot13).toBe('Nhen');

    const entRes = runOfflineLab('entropy', 'AURA deterministic plain text check');
    expect(entRes.badge).toBe('REAL');
    expect(typeof entRes.entropyBitsPerByte).toBe('number');
  });
});
