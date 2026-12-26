import { describe, expect, it } from 'vitest';
import {
  createUser,
  getUserByEmail,
  verifyPassword,
  hashPassword,
  signJwt,
  verifyJwt,
  createApiToken,
  listApiTokens,
  revokeApiToken,
  resolveUserFromRequest,
  generateOtp,
  storeOtp,
  verifyOtp,
  createTokens,
  TIER_LIMITS,
} from '../src/lib/auth';
import { getDb } from '../src/lib/db';
import { handleMcpRpc } from '../src/lib/mcp';
import {
  checkRateLimit,
  consumeQuota,
  listActionReceipts,
  redactSensitiveOutput,
  undoActionReceipt,
} from '../src/lib/policy';
import { executeTool } from '../src/lib/tools';

describe('Auth, Policy, Receipts & MCP Bridge Suite', () => {
  it('creates users, verifies passwords, signs/verifies JWTs, and issues revocable API tokens', () => {
    const email = `aditya-${Date.now()}@aura.local`;
    const passwordHash = hashPassword('strong-password-123');
    const user = createUser(email, 'Aditya', passwordHash, 'pro');
    expect(user.email).toBe(email);

    // Verify password works
    expect(verifyPassword('strong-password-123', passwordHash)).toBe(true);
    expect(verifyPassword('wrong-pass', passwordHash)).toBe(false);

    // Test JWT signing/verification
    const jwt = signJwt({ userId: user.id, email: user.email, tier: user.tier, type: 'access' }, 900);
    const decoded = verifyJwt(jwt);
    expect(decoded?.userId).toBe(user.id);
    expect(verifyJwt(`${jwt}tamper`)).toBeNull();

    // Test API tokens
    const issued = createApiToken(user.id, 'Desktop Peer');
    const req = new Request('http://localhost/api/auth', {
      headers: { Authorization: `Bearer ${issued.token}` },
    });
    const resolved = resolveUserFromRequest(req);
    expect(resolved.authenticated).toBe(true);
    expect(resolved.userId).toBe(user.id);

    expect(revokeApiToken(user.id, issued.id)).toBe(true);
    const afterRevoke = resolveUserFromRequest(req);
    expect(afterRevoke.authenticated).toBe(false);
  });

  it('tests OTP flow for signup and signin', () => {
    const email = `otp-test-${Date.now()}@aura.local`;
    const passwordHash = hashPassword('test-password-123');
    const user = createUser(email, 'OTP User', passwordHash, 'plus');

    // Test signup OTP
    const signupCode = generateOtp();
    storeOtp(email, signupCode, 'signup');
    const signupVerify = verifyOtp(email, signupCode, 'signup');
    expect(signupVerify.valid).toBe(true);

    // Test signin OTP - wrong code first
    const signinCode = generateOtp();
    storeOtp(email, signinCode, 'signin');
    const wrongVerify = verifyOtp(email, '000000', 'signin');
    expect(wrongVerify.valid).toBe(false);
    expect(wrongVerify.error).toBe('Invalid code');

    // Now correct code
    const signinVerify = verifyOtp(email, signinCode, 'signin');
    expect(signinVerify.valid).toBe(true);

    // Test token creation
    const { accessToken, refreshToken } = createTokens(user);
    const accessDecoded = verifyJwt(accessToken);
    expect(accessDecoded?.type).toBe('access');
    expect(accessDecoded?.userId).toBe(user.id);

    const refreshDecoded = verifyJwt(refreshToken);
    expect(refreshDecoded?.type).toBe('refresh');
  });

  it('enforces tier quotas, token-bucket rate limits, and credential output redaction', () => {
    const qUser = `quota-${Date.now()}`;
    expect(consumeQuota(qUser, 'free', 'agent', 1).allowed).toBe(true);
    expect(consumeQuota(qUser, 'free', 'agent', 1).allowed).toBe(true);
    const over = consumeQuota(qUser, 'free', 'agent', 1);
    expect(over.allowed).toBe(false);

    const rlKey = `rl-${Date.now()}`;
    expect(checkRateLimit(rlKey, 2, 0).allowed).toBe(true);
    expect(checkRateLimit(rlKey, 2, 0).allowed).toBe(true);
    expect(checkRateLimit(rlKey, 2, 0).allowed).toBe(false);

    const dirty = 'Use sk-1234567890abcdef1234 and Bearer abcdefghijklmnopqrstuv for auth';
    const { sanitized, redactedCount } = redactSensitiveOutput(dirty);
    expect(redactedCount).toBe(2);
    expect(sanitized).toContain('[REDACTED_API_KEY]');
    expect(sanitized).toContain('[REDACTED_TOKEN]');
  });

  it('records 24h reversible receipts and rolls back device state on undo', async () => {
    const db = getDb();
    const before = db.prepare('SELECT state_json FROM devices WHERE id = ?').get('bedroom-fan') as { state_json: string };
    const execRes = await executeTool('smart_home_control', { deviceId: 'bedroom-fan', action: 'toggle' });
    expect(execRes.ok).toBe(true);

    const receipts = listActionReceipts('default');
    const latest = receipts.find((r) => r.tool === 'smart_home_control' && r.status === 'executed');
    expect(latest).toBeDefined();

    const undo = undoActionReceipt(latest!.id);
    expect(undo.ok).toBe(true);

    const after = db.prepare('SELECT state_json FROM devices WHERE id = ?').get('bedroom-fan') as { state_json: string };
    expect(after.state_json).toBe(before.state_json);
  });

  it('handles MCP JSON-RPC 2.0 initialize, tools/list, and ROE-gated tools/call', async () => {
    const initRes = await handleMcpRpc({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect(initRes.status).toBe(200);
    expect((initRes.payload.result as { serverInfo: { name: string } }).serverInfo.name).toBe('aura-mcp-bridge');

    const listRes = await handleMcpRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (listRes.payload.result as { tools: unknown[] }).tools;
    // Core + per-user custom tools + ROE-gated security connectors
    expect(tools.length).toBeGreaterThanOrEqual(39);

    const callCalc = await handleMcpRpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'calculator', arguments: { expression: '12 * 12' } },
    });
    const calcResult = callCalc.payload.result as { isError: boolean; structuredContent: { data: { value: number } } };
    expect(calcResult.isError).toBe(false);
    expect(calcResult.structuredContent.data.value).toBe(144);

    const callSec = await handleMcpRpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'sec_nmap', arguments: { target: 'unauthorized.example.net' } },
    });
    const secResult = callSec.payload.result as { isError: boolean };
    expect(secResult.isError).toBe(true);
  });

  it('verifies tier limits are correctly configured (unlimited for personal use)', () => {
    expect(TIER_LIMITS.free.dailyChat).toBe(-1);
    expect(TIER_LIMITS.free.dailyAgent).toBe(-1);
    expect(TIER_LIMITS.free.dailyVoiceMin).toBe(-1);

    expect(TIER_LIMITS.plus.dailyChat).toBe(-1);
    expect(TIER_LIMITS.plus.dailyAgent).toBe(-1);
    expect(TIER_LIMITS.plus.dailyVoiceMin).toBe(-1);

    expect(TIER_LIMITS.pro.dailyChat).toBe(-1);
    expect(TIER_LIMITS.pro.dailyAgent).toBe(-1);
    expect(TIER_LIMITS.pro.dailyVoiceMin).toBe(-1);
  });
});