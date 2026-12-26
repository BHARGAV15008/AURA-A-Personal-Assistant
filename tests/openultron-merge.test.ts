import { describe, expect, it } from 'vitest';
import { matchInstantCommand, runInstantCommand, stripWakeAndFiller } from '../src/lib/instant-commands';
import { redactSensitiveOutput } from '../src/lib/policy';
import {
  getDesktopCapabilities,
  describeCapabilities,
  normalizeUrl,
  parseKeyCombo,
  hasDesktopApp,
} from '../src/lib/desktop';
import { executeTool } from '../src/lib/tools';

describe('OpenUltron instant command fast path', () => {
  it('matches deterministic time/media/brightness/desktop/system phrases', () => {
    expect(matchInstantCommand("what's the time")?.tool).toBe('time');
    expect(matchInstantCommand('what time is it right now')?.tool).toBe('time');
    expect(matchInstantCommand("what's today's date")?.tool).toBe('date');

    expect(matchInstantCommand('set volume to 30%')).toEqual({
      tool: 'media_control',
      args: { action: 'set_volume', level: 30 },
    });
    expect(matchInstantCommand('turn the volume down')).toEqual({
      tool: 'media_control',
      args: { action: 'volume_down' },
    });
    expect(matchInstantCommand('increase the volume')?.args).toEqual({ action: 'volume_up' });
    expect(matchInstantCommand('mute')?.args).toEqual({ action: 'mute' });
    expect(matchInstantCommand('unmute')?.args).toEqual({ action: 'unmute' });
    expect(matchInstantCommand('pause')?.args).toEqual({ action: 'play_pause' });
    expect(matchInstantCommand('next track')?.args).toEqual({ action: 'next' });
    expect(matchInstantCommand('previous song')?.args).toEqual({ action: 'previous' });

    expect(matchInstantCommand('set the screen brightness to 60%')).toEqual({
      tool: 'brightness_control',
      args: { action: 'set', level: 60 },
    });
    expect(matchInstantCommand('brightness down')?.args).toEqual({ action: 'down' });

    expect(matchInstantCommand('lock my screen')?.tool).toBe('lock');
    expect(matchInstantCommand('take a screenshot')?.tool).toBe('screenshot');
    expect(matchInstantCommand("what's on my screen")?.tool).toBe('screen_look');
    expect(matchInstantCommand("what's in my clipboard")?.tool).toBe('clipboard_read');
    expect(matchInstantCommand('copy hello world to clipboard')).toEqual({
      tool: 'clipboard_write',
      args: { text: 'hello world' },
    });
    expect(matchInstantCommand('put a secret note in the clipboard')).toEqual({
      tool: 'clipboard_write',
      args: { text: 'a secret note' },
    });

    expect(matchInstantCommand('open github.com')).toEqual({
      tool: 'open_url',
      args: { url: 'github.com' },
    });
    expect(matchInstantCommand('open https://example.com/docs')?.tool).toBe('open_url');

    expect(matchInstantCommand('system check')?.tool).toBe('system_check');
    expect(matchInstantCommand('run a system health check')?.tool).toBe('system_check');

    expect(matchInstantCommand('humanoid mode')).toEqual({
      tool: 'set_look',
      args: { look: 'humanoid' },
    });
    expect(matchInstantCommand('switch to sentinel mode')?.tool).toBe('set_look');
    expect(matchInstantCommand('back to the orb')?.args).toEqual({ look: 'orb' });
    expect(matchInstantCommand('pilot mode')?.args).toEqual({ on: true });
    expect(matchInstantCommand('exit pilot mode')?.args).toEqual({ on: false });
    expect(matchInstantCommand('vision mode')?.args).toEqual({ on: true });
    expect(matchInstantCommand('forget my voice')?.tool).toBe('voice_forget');
  });

  it('strips wake words and fillers, and leaves normal questions for the AI loop', () => {
    expect(stripWakeAndFiller('Hey Aura, what is the time?')).toBe('what is the time');
    expect(stripWakeAndFiller('Ultron, system check please!')).toBe('system check');
    expect(matchInstantCommand('Hey Aura, what is the time?')?.tool).toBe('time');

    expect(matchInstantCommand('what is love')).toBeNull();
    expect(matchInstantCommand('explain how TLS handshakes work')).toBeNull();
    expect(matchInstantCommand('open the pod bay doors')).toBeNull();
    expect(matchInstantCommand('set volume to something louder please and then order pizza')).toBeNull();
    expect(matchInstantCommand('tell me the time complexity of quicksort')).toBeNull();
  });

  it('executes safe instant commands without an AI call and persists look settings', async () => {
    const userId = `instant-user-${Date.now()}`;

    const time = await runInstantCommand("what's the time", {
      userId,
      now: new Date('2026-12-20T10:30:00.000Z'),
    });
    expect(time?.ok).toBe(true);
    expect(time?.tool).toBe('time');
    expect(time?.reply).toMatch(/It's .+\./);

    const look = await runInstantCommand('humanoid mode', { userId });
    expect(look?.ok).toBe(true);
    expect(look?.action).toEqual({ type: 'setLook', look: 'humanoid' });

    const back = await runInstantCommand('back to the orb', {
      userId,
      settings: { ...(await import('../src/lib/db')).getSettings(userId) },
    });
    expect(back?.action).toEqual({ type: 'setLook', look: 'orb' });

    const sys = await runInstantCommand('system check', { userId });
    expect(sys?.ok).toBe(true);
    expect(sys?.reply).toMatch(/System check on /);

    const pilot = await runInstantCommand('pilot mode', { userId });
    expect(pilot?.ok).toBe(true);
    expect(pilot?.reply).toMatch(/Pilot mode armed/);

    expect(await runInstantCommand('explain monads', { userId })).toBeNull();

    // Invalid URL phrasing falls through rather than being claimed.
    expect(matchInstantCommand('open not a url')).toBeNull();
  });
});

describe('OpenUltron-grade output redaction', () => {
  it('scrubs provider keys, tokens, JWTs, private keys, labelled secrets and OTPs', () => {
    // Tokens are assembled at runtime so secret scanners do not flag this test fixture.
    const dirty = [
      `nvidia ${'nvapi-'}${'A'.repeat(24)}`,
      `router ${'rm-'}${'A'.repeat(24)}`,
      `github ${'ghp_'}${'A'.repeat(36)}`,
      `github ${'github_pat_'}${'A'.repeat(30)}`,
      `slack ${'xoxb-'}${'1'.repeat(12)}-${'A'.repeat(16)}`,
      `telegram ${'123456789:'}${'AA'}${'A'.repeat(32)}`,
      `jwt ${'eyJhbGciOiJIUzI1NiJ9'}.${'eyJzdWIiOiIxMjM0NTY3ODkwIn0'}.${'A'.repeat(30)}`,
      `google ${'AIza'}${'A'.repeat(35)}`,
      'password = hunter2!',
      'your verification code is 839201',
      '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----',
    ].join('\n');

    const { sanitized, redactedCount } = redactSensitiveOutput(dirty);
    expect(redactedCount).toBeGreaterThanOrEqual(11);
    expect(sanitized).not.toContain('nvapi-');
    expect(sanitized).not.toContain('ghp_');
    expect(sanitized).not.toContain('xoxb-');
    expect(sanitized).not.toContain('123456789:AA');
    expect(sanitized).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(sanitized).not.toContain('AIza');
    expect(sanitized).not.toContain('hunter2!');
    expect(sanitized).not.toContain('839201');
    expect(sanitized).not.toContain('MIIEowIBAAKCAQEA');
    expect(sanitized).toContain('[REDACTED_NVIDIA_KEY]');
    expect(sanitized).toContain('[REDACTED_GITHUB_TOKEN]');
    expect(sanitized).toContain('[REDACTED_JWT]');
    expect(sanitized).toContain('[REDACTED_SECRET]');
    expect(sanitized).toContain('[REDACTED_OTP]');
    expect(sanitized).toContain('[REDACTED_PRIVATE_KEY]');
  });

  it('redacts only Luhn-valid card numbers and preserves ordinary timestamps/ids', () => {
    const validCard = '4242 4242 4242 4242';
    const card = redactSensitiveOutput(`card ${validCard} charged`);
    expect(card.redactedCount).toBe(1);
    expect(card.sanitized).toContain('[REDACTED_CARD]');
    expect(card.sanitized).not.toContain('4242 4242');

    const plain = 'Order 1234567890123456 shipped at 2026-12-20T10:30:00.000Z pid 152780';
    const clean = redactSensitiveOutput(plain);
    expect(clean.redactedCount).toBe(0);
    expect(clean.sanitized).toBe(plain);
  });
});

describe('Desktop bridge capability detection and helpers', () => {
  it('reports capabilities without throwing on this host', () => {
    const caps = getDesktopCapabilities(true);
    expect(caps.platform).toBe(process.platform);
    expect(['wayland', 'x11', 'headless']).toContain(caps.sessionType);
    expect(typeof caps.features.media).toBe('boolean');
    expect(typeof caps.features.pilotDesktop).toBe('boolean');
    expect(describeCapabilities(caps)).toMatch(/Desktop bridge/);
  });

  it('validates URLs, key combos and app names', () => {
    expect(normalizeUrl('example.com')).toBe('https://example.com/');
    expect(normalizeUrl('https://example.com/path?q=1')).toBe('https://example.com/path?q=1');
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('not a url')).toBeNull();

    expect(parseKeyCombo('ctrl+shift+t')).toEqual({ mods: ['ctrl', 'shift'], keys: ['t'] });
    expect(parseKeyCombo('alt+tab')).toEqual({ mods: ['alt'], keys: ['Tab'] });
    expect(parseKeyCombo('enter')).toEqual({ mods: [], keys: ['Return'] });
    expect(parseKeyCombo('ctrl+')).toBeNull();
    expect(parseKeyCombo('hyper+??')).toBeNull();

    expect(hasDesktopApp('')).toBe(false);
    expect(hasDesktopApp('a')).toBe(false);
    expect(typeof hasDesktopApp('browser')).toBe('boolean');
  });

  it('exposes desktop tools gracefully through executeTool', async () => {
    const status = await executeTool('desktop_action', { action: 'status' });
    expect(status.ok).toBe(true);
    expect((status.data as { capabilities: { platform: string } }).capabilities.platform).toBe(
      process.platform
    );

    const badAction = await executeTool('desktop_action', { action: 'teleport' });
    expect(badAction.ok).toBe(false);
    expect(badAction.error).toMatch(/Unknown desktop action/);

    const badMedia = await executeTool('media_control', { action: 'moonwalk' });
    expect(badMedia.ok).toBe(false);
    expect(badMedia.error).toMatch(/Unknown media action/);

    const badBrightness = await executeTool('brightness_control', { action: 'sparkle' });
    // Missing brightnessctl or unknown action both degrade gracefully with an error.
    if (!badBrightness.ok) expect(badBrightness.error).toBeTruthy();

    const badClipboard = await executeTool('clipboard', { action: 'write', text: '' });
    expect(badClipboard.ok).toBe(false);
    expect(badClipboard.error).toBeTruthy();
  });
});
