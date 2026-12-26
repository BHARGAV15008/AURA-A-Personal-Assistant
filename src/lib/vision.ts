import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { findBin } from './desktop';

const execFileAsync = promisify(execFile);

/**
 * Screen + camera vision for AURA (ported from OpenUltron's vision mode).
 * A single frame is sent only when the user asks a question; nothing is
 * recorded. Cloud providers run on the free NVIDIA / OpenRouter tiers when
 * configured, with a local Ollama vision model as the offline fallback.
 */

export interface VisionResult {
  ok: boolean;
  text?: string;
  provider?: string;
  error?: string;
}

interface ParsedImage {
  mime: string;
  base64: string;
}

const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];

export function parseImageDataUrl(input: unknown): ParsedImage | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 16_000_000) return null;
  let mime = '';
  let base64 = '';
  const dataUrl = trimmed.match(/^data:([^;,]+);base64,(.+)$/s);
  if (dataUrl) {
    mime = dataUrl[1].toLowerCase();
    base64 = dataUrl[2];
  } else if (/^[A-Za-z0-9+/=\r\n]+$/.test(trimmed) && trimmed.length > 32) {
    base64 = trimmed;
  } else {
    return null;
  }
  if (mime && !IMAGE_MIMES.includes(mime)) return null;
  const compact = base64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+=*$/.test(compact) || compact.length < 32) return null;

  // Sniff the magic bytes (base64 prefixes never contain + or / in the first
  // few characters for these formats, so prefix checks are reliable).
  if (compact.startsWith('/9j/')) mime = 'image/jpeg';
  else if (compact.startsWith('iVBOR')) mime = 'image/png';
  else if (compact.startsWith('UklGR')) mime = 'image/webp';
  else return null;

  return { mime, base64: compact };
}

/**
 * Downscale and normalise any supported frame to a JPEG <= maxDim pixels using
 * ffmpeg (already present on most Linux desktops). Falls back to the original
 * bytes when ffmpeg is unavailable.
 */
export async function prepareImageForVision(
  image: string,
  maxDim = 896
): Promise<ParsedImage | null> {
  const parsed = parseImageDataUrl(image);
  if (!parsed) return null;
  const ffmpeg = findBin('ffmpeg');
  if (!ffmpeg) return parsed;

  const id = crypto.randomBytes(6).toString('hex');
  const ext = parsed.mime === 'image/png' ? 'png' : parsed.mime === 'image/webp' ? 'webp' : 'jpg';
  const inputPath = path.join(os.tmpdir(), `aura-vision-${id}.${ext}`);
  const outputPath = path.join(os.tmpdir(), `aura-vision-${id}.jpg`);
  try {
    fs.writeFileSync(inputPath, Buffer.from(parsed.base64, 'base64'));
    await execFileAsync(
      ffmpeg,
      [
        '-y',
        '-loglevel',
        'error',
        '-i',
        inputPath,
        '-vf',
        `scale='min(${maxDim},iw)':-2`,
        '-q:v',
        '4',
        outputPath,
      ],
      { timeout: 9000, maxBuffer: 2 * 1024 * 1024 }
    );
    const out = fs.readFileSync(outputPath);
    if (out.length === 0 || out.length > 3_000_000) return parsed;
    return { mime: 'image/jpeg', base64: out.toString('base64') };
  } catch {
    return parsed;
  } finally {
    try {
      fs.rmSync(inputPath, { force: true });
    } catch {
      // ignore
    }
    try {
      fs.rmSync(outputPath, { force: true });
    } catch {
      // ignore
    }
  }
}

export const SCREEN_PROMPT =
  "You are AURA's eyes looking at the user's computer screen. Answer the user's question directly " +
  'from the screenshot. Read visible text, names, error messages, buttons and values exactly. ' +
  'Only describe what is actually visible; say clearly when you cannot tell. ' +
  'Under 120 words, plain text, no markdown.';

export const CAMERA_PROMPT =
  "You are the eyes of a voice assistant, looking through the user's webcam. The user said: " +
  '"{q}". Answer what they asked from the image, directly. Name objects and products exactly ' +
  '(brand, model, size, colour, any text you can read). When asked, estimate amounts and calories, ' +
  'say if food looks cooked or raw, and judge what the person is doing with their face, hands or ' +
  'body and how to do it better. Say clearly when you can\'t tell. Under 120 words, plain text.';

interface CloudProvider {
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

function cloudProviders(): CloudProvider[] {
  const list: CloudProvider[] = [];
  const nvidiaKey = process.env.NVIDIA_API_KEY?.trim();
  if (nvidiaKey) {
    const baseUrl = (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');
    list.push({
      name: 'nvidia',
      baseUrl,
      apiKey: nvidiaKey,
      model: process.env.AURA_VISION_CLOUD || 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    });
    list.push({
      name: 'nvidia',
      baseUrl,
      apiKey: nvidiaKey,
      model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    });
  }
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    const baseUrl = 'https://openrouter.ai/api/v1';
    list.push({
      name: 'openrouter',
      baseUrl,
      apiKey: openRouterKey,
      model: 'nvidia/nemotron-3.5-super-vl:free',
    });
    list.push({
      name: 'openrouter',
      baseUrl,
      apiKey: openRouterKey,
      model: 'google/gemma-4-26b-a4b-it:free',
    });
  }
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    list.push({
      name: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      apiKey: groqKey,
      model: 'meta-llama/llama-4-scout-17b-16e-instruct',
    });
  }
  return list;
}

export function visionStatus(): { cloudProviders: string[]; localConfigured: boolean } {
  return {
    cloudProviders: cloudProviders().map((p) => `${p.name}:${p.model}`),
    localConfigured: Boolean(process.env.OLLAMA_HOST || findBin('ollama')),
  };
}

async function askOpenAiCompatible(
  provider: CloudProvider,
  parsed: ParsedImage,
  prompt: string
): Promise<string | null> {
  try {
    const res = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.apiKey}`,
      },
      body: JSON.stringify({
        model: provider.model,
        max_tokens: 400,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              {
                type: 'image_url',
                image_url: { url: `data:${parsed.mime};base64,${parsed.base64}` },
              },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | Array<{ text?: string }> | null } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    const text = typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? content.map((c) => c.text || '').join(' ')
        : '';
    const cleaned = text.trim();
    return cleaned || null;
  } catch {
    return null;
  }
}

async function askOllamaLocal(parsed: ParsedImage, prompt: string): Promise<string | null> {
  if (!process.env.OLLAMA_HOST && !findBin('ollama')) return null;
  const base = (process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  try {
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.AURA_VISION_MODEL || 'qwen3.5:2b',
        stream: false,
        think: false,
        messages: [{ role: 'user', content: prompt, images: [parsed.base64] }],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { message?: { content?: string } };
    const text = (json.message?.content || '').trim();
    return text || null;
  } catch {
    return null;
  }
}

export async function analyzeImage(input: {
  image: string;
  question?: string;
  prompt?: string;
}): Promise<VisionResult> {
  const parsed = await prepareImageForVision(input.image);
  if (!parsed) return { ok: false, error: 'Frame is not a valid JPEG/PNG/WebP image.' };
  const question = String(input.question ?? '').trim().slice(0, 400);
  const prompt = input.prompt
    ? input.prompt
    : SCREEN_PROMPT + (question ? ` The user asked: "${question}"` : '');

  // Local first for privacy; cloud providers are the backup.
  const local = await askOllamaLocal(parsed, prompt);
  if (local) return { ok: true, text: local, provider: 'ollama-local' };

  for (const provider of cloudProviders()) {
    const text = await askOpenAiCompatible(provider, parsed, prompt);
    if (text) return { ok: true, text, provider: `${provider.name}:${provider.model}` };
  }

  return {
    ok: false,
    error:
      'No vision model answered. Configure NVIDIA_API_KEY / OPENROUTER_API_KEY / GROQ_API_KEY or a local Ollama vision model.',
  };
}
