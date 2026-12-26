import {
  brightnessControl,
  clipboardRead,
  clipboardWrite,
  describeCapabilities,
  getDesktopCapabilities,
  hasDesktopApp,
  launchApp,
  lockScreen,
  mediaControl,
  openUrl,
  quickSystemStatus,
  takeScreenshot,
} from './desktop';
import { getSettings, updateSettings } from './db';
import { redactSensitiveOutput } from './policy';
import { analyzeImage } from './vision';
import type { AuraSettings } from './types';

/**
 * OpenUltron-style instant commands: a deterministic fast path (~0.1 s, no
 * AI call) for the phrases people repeat all day — time, volume, media,
 * brightness, lock, screenshot, clipboard, open app/site, screen look,
 * system check, Pilot / vision / humanoid mode.
 *
 * Anything longer, compound or question-shaped falls through to the normal
 * agent loop. Every match is anchored to the full sentence on purpose.
 */

export interface InstantPlan {
  tool: string;
  args: Record<string, unknown>;
}

export type InstantUiAction =
  | { type: 'setLook'; look: 'orb' | 'humanoid' }
  | { type: 'openView'; view: string; vision?: boolean };

export interface InstantResult {
  ok: boolean;
  reply: string;
  tool: string;
  args: Record<string, unknown>;
  action?: InstantUiAction;
  data?: Record<string, unknown>;
  /** True when a side-effect command was refused because no biometric session was supplied. */
  blocked?: boolean;
}

export const INSTANT_TOOL_TIERS: Record<string, number> = {
  time: 0,
  date: 0,
  media_control: 1,
  brightness_control: 1,
  clipboard_read: 1,
  clipboard_write: 1,
  screenshot: 1,
  screen_look: 1,
  open_url: 1,
  open_app: 1,
  lock: 1,
  system_check: 0,
  vision_mode: 0,
  pilot_mode: 0,
  set_look: 0,
  voice_forget: 1,
  voice_setup: 0,
};

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Strip wake words, fillers and trailing punctuation without touching the command body. */
export function stripWakeAndFiller(raw: string, wakeWord = 'Aura'): string {
  let text = raw.replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
  const wake = wakeWord.trim();
  const wakeRe = wake ? new RegExp(`^${escapeRe(wake)}\\b[\\s,:-]*`, 'i') : null;
  const lead =
    /^(?:(?:hey|hi|ok|okay|yo|please|can you|could you|would you|will you)\b[\s,:-]*)+/i;
  for (let i = 0; i < 6; i++) {
    const before = text;
    text = text.replace(lead, '');
    if (wakeRe) text = text.replace(wakeRe, '');
    text = text.replace(/^(?:aura|ultron)\b[\s,:-]*/i, '');
    if (text === before) break;
  }
  text = text.replace(/[.!?]+$/g, '').trim();
  text = text.replace(/\s+please$/i, '').trim();
  if (/\s+now$/i.test(text) && !/\bright\s+now$/i.test(text)) {
    text = text.replace(/\s+now$/i, '').trim();
  }
  text = text.replace(/[.!?]+$/g, '').trim();
  return text;
}

const RE = {
  pilotOff: /^(?:exit|close|stop|end|leave|turn off|switch off|disable|quit) (?:the )?pilot(?: mode)?$/i,
  pilotOn:
    /^(?:(?:open|start|turn on|switch to|go to|enter|enable|arm) (?:the )?pilot(?: mode)?(?: on)?|pilot mode(?: on)?)$/i,
  visionOff: /^(?:exit|close|stop|end|leave|turn off|switch off|disable) (?:the )?(?:vision|camera|video) mode$/i,
  visionOn:
    /^(?:(?:open|start|turn on|switch to|go to|enter|enable) (?:the )?(?:vision|camera|video) mode(?: on)?|(?:vision|camera|video) mode(?: on)?)$/i,
  lookOn:
    /^(?:(?:switch|change|turn|go|set|take)\s+(?:me\s+)?(?:to|into|on)?\s*|(?:enable|open|start|activate|show)\s+)?(?:the\s+)?(?:sentinel|humanoid|hologram)(?:\s+(?:mode|form|version|look|avatar))?(?:\s+mode)?$/i,
  lookOff:
    /^(?:(?:back|switch|change|turn|go)\s+(?:me\s+)?(?:to\s+)?(?:the\s+)?orb(?:\s+mode)?|(?:exit|close|stop|end|leave|turn off|switch off|disable|deactivate|hide)\s+(?:the\s+)?(?:sentinel|humanoid|hologram)(?:\s+(?:mode|form|version|look|avatar))?|(?:the\s+)?orb mode)$/i,
  time:
    /^(?:what(?:'s| is) (?:the )?time(?: is it)?(?: right now| now)?|what time is it(?: right now| now)?|tell me (?:the )?time|current time|time(?: now)?|time kya hai|kitne baje hain)$/i,
  date:
    /^(?:what(?:'s| is) (?:the |today'?s )?(?:date|day)(?: today)?|what day is (?:it|today)|today'?s date|what(?:'s| is) today'?s date|date(?: today)?|aaj ki tareekh)$/i,
  volumeSet:
    /^(?:(?:set|change|put|make|turn) )?(?:the )?volume(?: to| at)? (\d{1,3}) ?(?:%|percent)?$/i,
  volumeStep:
    /^(?:(?:turn|make|put|take) )?(?:the )?volume (up|down)(?: a (?:bit|little))?$|^(?:increase|raise) (?:the )?volume$|^(?:decrease|lower|reduce) (?:the )?volume$/i,
  mute: /^(un)?mute(?: (?:the )?(?:sound|audio|volume))?$/i,
  playPause:
    /^(?:pause|play|resume|unpause)(?: it| this| that)?(?: (?:the )?(?:music|song|video|media|reel))?(?: again)?$/i,
  next: /^(?:(?:next|skip)(?: (?:the )?(?:song|track|video))?|play (?:the )?next(?: song| track)?)$/i,
  previous:
    /^(?:(?:previous|prev|last)(?: (?:song|track|video))?|play (?:the )?(?:previous|last)(?: song| track)?)$/i,
  brightnessSet:
    /^(?:(?:set|change|put|make) )?(?:the )?(?:screen )?brightness(?: to| at)? (\d{1,3}) ?(?:%|percent)?$/i,
  brightnessStep:
    /^(?:(?:turn|make|put) )?(?:the )?(?:screen )?brightness (up|down)(?: a (?:bit|little))?$|^(?:increase|raise|decrease|lower|reduce) (?:the )?(?:screen )?brightness(?: a (?:bit|little))?$/i,
  lock: /^lock(?: (?:my |the )?(?:pc|computer|laptop|screen|system|session))?$/i,
  screenshot:
    /^(?:(?:take|grab|capture) )?(?:a )?screenshot(?: of (?:my |the )?screen)?$|^capture (?:my |the )?screen$/i,
  screenLook:
    /^(?:(?:what(?:'s| is) on|describe|read|look at|check) (?:my |the )?screen(?: right now| now)?|what am i (?:looking at|seeing)(?: right now)?|what(?:'s| is) on my screen)$/i,
  clipboardRead:
    /^(?:what(?:'s| is) (?:in|on) (?:my |the )?clipboard|(?:read|show|get|paste|check) (?:me )?(?:my |the )?clipboard)$/i,
  clipboardWrite: /^copy (.+?)(?: (?:to|into) (?:the |my )?clipboard)?$/i,
  clipboardPut: /^(?:put|write|save) (.+?) (?:to|into|on|in) (?:the |my )?clipboard$/i,
  openUrl:
    /^(?:open|go to|visit|launch) (?:the )?(?:website |site |url )?(https?:\/\/\S+|www\.\S+|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?)$/i,
  openApp: /^(?:open|launch|start) (?:the |my )?(.{2,40})$/i,
  systemCheck:
    /^(?:(?:run )?(?:a )?(?:system|pc|computer|laptop|machine|hardware)(?:'s)? (?:health )?(?:check|scan|test|diagnostics?|status)|(?:check|scan|test|diagnose|analy[sz]e) (?:up )?(?:my |the |your |this )?(?:whole |full )?(?:system|pc|computer|laptop|machine|hardware)(?:'s)?(?: health)?|(?:system|pc) (?:health|status|check))$/i,
  voiceForget: /^(?:forget|delete|reset) my voice$/i,
  voiceSetup: /^(?:learn|train on|record|set up|remember) my voice$/i,
};

/** Pure planner: text -> { tool, args } or null. No side effects, unit-testable. */
export function matchInstantCommand(
  rawText: string,
  opts: { wakeWord?: string } = {}
): InstantPlan | null {
  const text = stripWakeAndFiller(rawText, opts.wakeWord ?? 'Aura');
  if (!text) return null;

  // Humanoid / Sentinel look (from OpenUltron's sentinel mode).
  if (RE.lookOff.test(text)) return { tool: 'set_look', args: { look: 'orb' } };
  if (RE.lookOn.test(text)) return { tool: 'set_look', args: { look: 'humanoid' } };

  if (RE.pilotOff.test(text)) return { tool: 'pilot_mode', args: { on: false } };
  if (RE.pilotOn.test(text)) return { tool: 'pilot_mode', args: { on: true } };
  if (RE.visionOff.test(text)) return { tool: 'vision_mode', args: { on: false } };
  if (RE.visionOn.test(text)) return { tool: 'vision_mode', args: { on: true } };

  if (RE.voiceForget.test(text)) return { tool: 'voice_forget', args: {} };
  if (RE.voiceSetup.test(text)) return { tool: 'voice_setup', args: {} };

  if (RE.time.test(text)) return { tool: 'time', args: {} };
  if (RE.date.test(text)) return { tool: 'date', args: {} };

  let m = RE.volumeSet.exec(text);
  if (m) {
    return {
      tool: 'media_control',
      args: { action: 'set_volume', level: Math.min(100, Math.max(0, Number(m[1]))) },
    };
  }
  m = RE.volumeStep.exec(text);
  if (m) {
    const down = /\b(down|decrease|lower|reduce)\b/i.test(text);
    return { tool: 'media_control', args: { action: down ? 'volume_down' : 'volume_up' } };
  }
  if (RE.mute.test(text)) {
    return { tool: 'media_control', args: { action: /^unmute/i.test(text) ? 'unmute' : 'mute' } };
  }
  if (RE.playPause.test(text)) return { tool: 'media_control', args: { action: 'play_pause' } };
  if (RE.next.test(text)) return { tool: 'media_control', args: { action: 'next' } };
  if (RE.previous.test(text)) return { tool: 'media_control', args: { action: 'previous' } };

  m = RE.brightnessSet.exec(text);
  if (m) {
    return {
      tool: 'brightness_control',
      args: { action: 'set', level: Math.min(100, Math.max(1, Number(m[1]))) },
    };
  }
  m = RE.brightnessStep.exec(text);
  if (m) {
    const down = /\b(down|decrease|lower|reduce)\b/i.test(text);
    return { tool: 'brightness_control', args: { action: down ? 'down' : 'up' } };
  }

  if (RE.lock.test(text)) return { tool: 'lock', args: {} };
  if (RE.screenshot.test(text)) return { tool: 'screenshot', args: {} };
  if (RE.screenLook.test(text)) return { tool: 'screen_look', args: { question: text } };

  if (RE.clipboardRead.test(text)) return { tool: 'clipboard_read', args: {} };
  m = RE.clipboardPut.exec(text);
  if (m) return { tool: 'clipboard_write', args: { text: m[1].trim() } };
  m = RE.clipboardWrite.exec(text);
  if (m && m[1].trim()) return { tool: 'clipboard_write', args: { text: m[1].trim() } };

  m = RE.openUrl.exec(text);
  if (m && openUrlCandidateValid(m[1])) return { tool: 'open_url', args: { url: m[1] } };

  m = RE.openApp.exec(text);
  if (m) {
    const candidate = m[1].trim();
    // Only claim "open X" when X is an installed desktop app / known alias.
    if (!/\s(?:and|then|to|for|with|in|on)\s/i.test(candidate) && hasDesktopApp(candidate)) {
      return { tool: 'open_app', args: { name: candidate } };
    }
  }

  if (RE.systemCheck.test(text)) return { tool: 'system_check', args: {} };

  return null;
}

function openUrlCandidateValid(raw: string): boolean {
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.');
  } catch {
    return false;
  }
}

function formatSystemCheck(): string {
  const s = quickSystemStatus();
  const parts = [
    `load ${s.loadAvg.map((n) => n.toFixed(2)).join(' / ')} on ${s.cpuCount} cores`,
    `memory ${s.memUsedPct}% used (${s.memFreeGb} GB free)`,
    s.diskUsedPct !== null ? `disk ${s.diskUsedPct}% used (${s.diskFreeGb} GB free)` : null,
    `up ${s.uptimeMin} min`,
  ].filter(Boolean);
  return `System check on ${s.hostname}: ${parts.join(' · ')}.`;
}

export async function runInstantCommand(
  rawText: string,
  ctx: {
    userId?: string;
    settings?: AuraSettings;
    now?: Date;
    /**
     * Whether the caller holds a verified voice/face session. When explicitly
     * false, side-effect commands (tier > 0) are refused without executing.
     * Defaults to true for internal/benchmark callers.
     */
    authorized?: boolean;
  } = {}
): Promise<InstantResult | null> {
  const userId = ctx.userId || 'default';
  const settings = ctx.settings ?? getSettings(userId);
  const plan = matchInstantCommand(rawText, { wakeWord: settings.wakeWord });
  if (!plan) return null;

  const { tool, args } = plan;
  const base = { tool, args };
  const tier = INSTANT_TOOL_TIERS[tool] ?? 1;
  if (tier > 0 && ctx.authorized === false) {
    return {
      ...base,
      ok: false,
      blocked: true,
      reply:
        'Voice or face verification required before I can run commands that control the desktop or change state. Verify in Voice & Vault or Gesture Control and try again.',
    };
  }

  try {
    switch (tool) {
      case 'set_look': {
        const look = args.look === 'humanoid' ? 'humanoid' : 'orb';
        updateSettings(userId, { orbStyle: look });
        return {
          ...base,
          ok: true,
          reply:
            look === 'humanoid'
              ? 'Switching to humanoid mode. Sentinel hologram online.'
              : 'Back to the orb.',
          action: { type: 'setLook', look },
        };
      }

      case 'pilot_mode': {
        if (!args.on) return { ...base, ok: true, reply: 'Pilot mode off.' };
        const caps = getDesktopCapabilities();
        const f = caps.features;
        const abilities = [
          f.typing ? 'type text' : null,
          f.keys ? 'press shortcuts' : null,
          f.windows ? 'list and focus windows' : null,
          f.screenshot ? 'take screenshots' : null,
          f.openUrl || f.launchApp ? 'open apps and sites' : null,
          f.brightness ? 'set brightness' : null,
          f.media ? 'control media' : null,
        ].filter(Boolean);
        return {
          ...base,
          ok: true,
          reply:
            'Pilot mode armed. On this machine I can ' +
            (abilities.length ? abilities.join(', ') : 'not drive the desktop yet') +
            '.' +
            (f.mouseClick ? '' : ' ' + f.mouseClickReason) +
            ' Try "type hello", "press ctrl+s", "open brave", or "what\'s on my screen".',
          data: { capabilities: describeCapabilities(caps) },
        };
      }

      case 'vision_mode': {
        const on = Boolean(args.on);
        return {
          ...base,
          ok: true,
          reply: on
            ? 'Vision mode is ready in Voice & Vault. Open the camera panel, show me anything and ask.'
            : 'Vision mode off.',
          action: { type: 'openView', view: 'voice', vision: on },
        };
      }

      case 'voice_forget': {
        const had = Boolean(settings.activeVoiceProfileId);
        if (had) updateSettings(userId, { activeVoiceProfileId: null });
        return {
          ...base,
          ok: true,
          reply: had
            ? "Done. I've cleared the active Voice ID and I'll answer any voice again."
            : "There's no active Voice ID to clear right now.",
        };
      }

      case 'voice_setup': {
        return {
          ...base,
          ok: true,
          reply: 'Voice setup is in Voice & Vault — record or upload a short sample and declare consent to enroll.',
          action: { type: 'openView', view: 'voice' },
        };
      }

      case 'time': {
        const now = ctx.now ?? new Date();
        const formatted = now.toLocaleTimeString('en-IN', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        });
        return { ...base, ok: true, reply: `It's ${formatted}.`, data: { iso: now.toISOString() } };
      }

      case 'date': {
        const now = ctx.now ?? new Date();
        const formatted = now.toLocaleDateString('en-IN', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        });
        return { ...base, ok: true, reply: `Today is ${formatted}.`, data: { iso: now.toISOString() } };
      }

      case 'media_control': {
        const res = await mediaControl(String(args.action), args.level as number | undefined);
        return { ...base, ok: res.ok, reply: res.message, data: res.data };
      }

      case 'brightness_control': {
        const res = await brightnessControl(String(args.action), args.level as number | undefined);
        return { ...base, ok: res.ok, reply: res.message, data: res.data };
      }

      case 'clipboard_read': {
        const res = await clipboardRead();
        if (!res.ok) return { ...base, ok: false, reply: res.message };
        const text = redactSensitiveOutput(String(res.data?.text ?? '')).sanitized;
        const reply = text
          ? `Your clipboard says: ${text.slice(0, 800)}${text.length > 800 ? '…' : ''}`
          : 'Your clipboard is empty.';
        return { ...base, ok: true, reply, data: { text } };
      }

      case 'clipboard_write': {
        const text = String(args.text ?? '');
        const res = await clipboardWrite(text);
        return { ...base, ok: res.ok, reply: res.message };
      }

      case 'screenshot': {
        const shot = await takeScreenshot();
        return {
          ...base,
          ok: shot.ok,
          reply: shot.ok ? `${shot.message} Ask "what's on my screen" to have me read it.` : shot.message,
          data: shot.data,
        };
      }

      case 'screen_look': {
        const shot = await takeScreenshot('screen-look');
        if (!shot.ok || !shot.path) return { ...base, ok: false, reply: shot.message };
        let image: string | null = null;
        try {
          image = `data:image/png;base64,${await readFileBase64(shot.path)}`;
        } catch {
          image = null;
        }
        if (!image) {
          return { ...base, ok: false, reply: `I captured the screen to ${shot.path}, but couldn't read it back.` };
        }
        const vision = await analyzeImage({ image, question: String(args.question ?? "What's on my screen?") });
        if (vision.ok && vision.text) {
          return {
            ...base,
            ok: true,
            reply: vision.text,
            data: { path: shot.path, provider: vision.provider },
          };
        }
        return {
          ...base,
          ok: true,
          reply:
            `I saved a screenshot to ${shot.path}, but couldn't analyse it: ${vision.error}. ` +
            'You can open the image to see it.',
          data: { path: shot.path, visionError: vision.error },
        };
      }

      case 'open_url': {
        const res = await openUrl(String(args.url));
        return { ...base, ok: res.ok, reply: res.message, data: res.data };
      }

      case 'open_app': {
        const res = await launchApp(String(args.name));
        return { ...base, ok: res.ok, reply: res.message, data: res.data };
      }

      case 'lock': {
        const res = await lockScreen();
        return { ...base, ok: res.ok, reply: res.message };
      }

      case 'system_check': {
        return { ...base, ok: true, reply: formatSystemCheck(), data: { system: quickSystemStatus() } };
      }

      default:
        return null;
    }
  } catch (err) {
    return {
      ...base,
      ok: false,
      reply: `Instant command failed: ${err instanceof Error ? err.message : 'unknown error'}`,
    };
  }
}

async function readFileBase64(filePath: string): Promise<string> {
  const fs = await import('node:fs/promises');
  const buf = await fs.readFile(filePath);
  return buf.toString('base64');
}
