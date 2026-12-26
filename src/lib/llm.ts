import { listMemories, searchMemoriesCombined } from './memory-extract';
import {
  buildPersonaPrompt,
  detectBehaviorChangeRequest,
  extractAndStripBehaviorTags,
  fenceRetrievedData,
} from './persona';
import { updateSettings } from './db';
import { redactSensitiveOutput } from './policy';
import { searchKb } from './rag';
import { executeTool, getToolDescriptors } from './tools';
import { getOrComputePromptPrefix, getPromptCacheStats, invalidateUserPromptCache } from './prompt-cache';
import path from 'node:path';
import type { AuraSettings, KbSearchHit, MemoryNode } from './types';

// Circuit breaker for failing LLM endpoints (HTTP 400/401/402/403/404/410/429)
const DEAD_ENDPOINT_UNTIL = new Map<string, number>();
const CIRCUIT_COOLDOWN_MS = 180_000;

function endpointCircuitKey(ep: { provider: string; baseUrl: string; model: string }): string {
  return `${ep.provider}:${ep.baseUrl}:${ep.model}`;
}

function isEndpointCircuitOpen(ep: { provider: string; baseUrl: string; model: string }): boolean {
  const until = DEAD_ENDPOINT_UNTIL.get(endpointCircuitKey(ep));
  if (!until) return false;
  if (Date.now() < until) return true;
  DEAD_ENDPOINT_UNTIL.delete(endpointCircuitKey(ep));
  return false;
}

function tripEndpointCircuit(ep: { provider: string; baseUrl: string; model: string }): void {
  DEAD_ENDPOINT_UNTIL.set(endpointCircuitKey(ep), Date.now() + CIRCUIT_COOLDOWN_MS);
}

function clearEndpointCircuit(ep: { provider: string; baseUrl: string; model: string }): void {
  DEAD_ENDPOINT_UNTIL.delete(endpointCircuitKey(ep));
}

function stripThinkBlocks(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

export interface LoopCallbacks {
  onToken: (delta: string) => void;
  onToolCall: (name: string, args: Record<string, unknown>) => void;
  onToolResult: (name: string, result: unknown) => void;
  onCitation: (hits: KbSearchHit[]) => void;
  onCacheStatus?: (cached: boolean) => void;
}

interface PlanAction {
  tool: string;
  args: Record<string, unknown>;
}

// Anthropic-compatible gateways often expose the OpenAI-compatible API under /v1.
function normalizeAnthropicBase(url: string): string {
  const trimmed = url.replace(/\/+$/, '');
  return /\/v\d+$/.test(trimmed) ? trimmed : `${trimmed}/v1`;
}

const PROVIDER_DEFAULTS: Record<string, { baseUrl: string; model: string; envKeys: string[] }> = {
  glm: {
    baseUrl: process.env.OPENAI_BASE_URL || 'https://api.z.ai/api/paas/v4',
    model: process.env.GLM_MODEL || 'glm-4.6',
    envKeys: ['GLM_API_KEY', 'OPENAI_API_KEY'],
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    envKeys: ['OPENAI_API_KEY'],
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    envKeys: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  },
  openrouter: {
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    envKeys: ['OPENROUTER_API_KEY'],
  },
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
    envKeys: ['GROQ_API_KEY'],
  },
  nvidia: {
    baseUrl: process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1',
    model: process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b',
    envKeys: ['NVIDIA_API_KEY', 'NVIDIA_NIM_API_KEY'],
  },
  anthropic: {
    baseUrl: normalizeAnthropicBase(process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com'),
    model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
    envKeys: ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN'],
  },
  ollama: {
    baseUrl: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434/v1',
    model: process.env.OLLAMA_SECURITY_MODEL || 'ultron-v2',
    envKeys: [],
  },
};

function getEnvKey(keys: string[]): string {
  for (const k of keys) {
    const val = process.env[k]?.trim();
    if (val) return val;
  }
  return '';
}

function hasAiProvider(settings: AuraSettings): boolean {
  if (settings.customAiApiKey) return true;
  return !!(
    process.env.GLM_API_KEY ||
    process.env.OPENAI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.OPENROUTER_API_KEY ||
    process.env.GROQ_API_KEY ||
    process.env.NVIDIA_API_KEY ||
    process.env.NVIDIA_NIM_API_KEY ||
    process.env.ANTHROPIC_API_KEY ||
    process.env.ANTHROPIC_AUTH_TOKEN
  );
}

async function detectLocalOllamaModel(baseUrl: string): Promise<string | null> {
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/models`, {
      signal: AbortSignal.timeout(700),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: Array<{ id?: string }> };
    return json.data?.[0]?.id || process.env.OLLAMA_SECURITY_MODEL || 'ultron-v2';
  } catch {
    return null;
  }
}

export interface AiEndpoint {
  provider: string;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export async function resolveAiEndpoints(settings: AuraSettings): Promise<AiEndpoint[]> {
  const pref = settings.llmProvider || 'auto';
  if (pref === 'local') return [];

  if (pref === 'custom') {
    if (!settings.customAiBaseUrl) return [];
    return [
      {
        provider: 'custom',
        baseUrl: settings.customAiBaseUrl.replace(/\/+$/, ''),
        model: settings.customAiModel || 'gpt-4o-mini',
        apiKey: settings.customAiApiKey || getEnvKey(['OPENAI_API_KEY', 'GLM_API_KEY']),
      },
    ];
  }

  if (pref === 'ollama') {
    const baseUrl = (settings.customAiBaseUrl || PROVIDER_DEFAULTS.ollama.baseUrl).replace(/\/+$/, '');
    const model = settings.customAiModel || (await detectLocalOllamaModel(baseUrl)) || PROVIDER_DEFAULTS.ollama.model;
    return [{ provider: 'ollama', baseUrl, model, apiKey: '' }];
  }

  if (pref !== 'auto' && PROVIDER_DEFAULTS[pref]) {
    const def = PROVIDER_DEFAULTS[pref];
    const apiKey = settings.customAiApiKey || getEnvKey(def.envKeys);
    if (!apiKey) return [];
    return [
      {
        provider: pref,
        baseUrl: (settings.customAiBaseUrl || def.baseUrl).replace(/\/+$/, ''),
        model: settings.customAiModel || def.model,
        apiKey,
      },
    ];
  }

  // Auto mode: 1) User-configured custom provider/key, 2) Any env provider key, 3) Local Ollama
  const endpoints: AiEndpoint[] = [];
  if (settings.customAiApiKey) {
    endpoints.push({
      provider: 'custom',
      baseUrl: (settings.customAiBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, ''),
      model: settings.customAiModel || 'gpt-4o-mini',
      apiKey: settings.customAiApiKey,
    });
  }

  const order =
    settings.mode === 'security' ||
    settings.mode === 'pentest' ||
    settings.mode === 'forensics' ||
    settings.mode === 'ethicalhacking'
      ? ['ollama', 'anthropic', 'nvidia', 'groq', 'glm', 'openai', 'gemini', 'openrouter']
      : ['groq', 'nvidia', 'anthropic', 'glm', 'openai', 'gemini', 'openrouter', 'ollama'];
  for (const p of order) {
    if (p === 'ollama') {
      const ollamaBase = PROVIDER_DEFAULTS.ollama.baseUrl.replace(/\/+$/, '');
      const detected = await detectLocalOllamaModel(ollamaBase);
      if (detected) {
        endpoints.push({
          provider: 'ollama',
          baseUrl: ollamaBase,
          model: settings.customAiModel || detected,
          apiKey: '',
        });
      }
      continue;
    }
    const def = PROVIDER_DEFAULTS[p];
    const key = getEnvKey(def.envKeys);
    if (key) {
      endpoints.push({
        provider: p,
        baseUrl: def.baseUrl.replace(/\/+$/, ''),
        model: settings.customAiModel || def.model,
        apiKey: key,
      });
    }
  }
  return endpoints;
}

export async function resolveAiEndpoint(settings: AuraSettings): Promise<AiEndpoint | null> {
  const [first] = await resolveAiEndpoints(settings);
  return first ?? null;
}

function detectLocalToolPlan(message: string, mode: AuraSettings['mode']): PlanAction[] {
  const m = message.trim();
  const lower = m.toLowerCase();
  const actions: PlanAction[] = [];

  if (/\b(what\s+time|current\s+time|time\s+is\s+it|date\s+today)\b/i.test(m) || /(?:समय|टाइम|कितने\s+बजे)/i.test(m)) {
    actions.push({ tool: 'get_time', args: {} });
  }

  const calcMatch = m.match(/(?:calculate|compute|eval|what\s+is)\s+([0-9+\-*/().%\s^]{3,})/i);
  if (calcMatch?.[1]) {
    actions.push({ tool: 'calculator', args: { expression: calcMatch[1].trim() } });
  }

  if (/\b(?:remember\s+globally\s+that|remember\s+globally|global\s+memory[:\s]+)\b/i.test(lower)) {
    const fact = m
      .replace(/^(?:please\s+)?(?:remember\s+globally(?:\s+that)?|global\s+memory[:\s]*)\s+/i, '')
      .trim();
    if (fact) actions.push({ tool: 'remember_fact', args: { content: fact, scope: 'global' } });
  } else if (/\b(?:remember\s+that|remember|note\s+that)\b/i.test(lower)) {
    const fact = m.replace(/^(?:please\s+)?(?:remember(?:\s+that)?|note\s+that)\s+/i, '').trim();
    if (fact) actions.push({ tool: 'remember_fact', args: { content: fact, scope: 'saved' } });
  }

  if (/\b(what\s+do\s+you\s+remember|recall|my\s+preferences|about\s+me)\b/i.test(lower)) {
    actions.push({ tool: 'recall_memory', args: { query: '' } });
  }

  if (
    /\b(fan|light|lights|lamp|thermostat|bedroom|living\s*room|study)\b/i.test(lower) &&
    /\b(turn\s+on|turn\s+off|switch|toggle|dim|set)\b/i.test(lower)
  ) {
    const deviceId = lower.includes('fan')
      ? 'bedroom-fan'
      : lower.includes('thermostat')
        ? 'study-thermostat'
        : 'living-room-lights';
    const action = lower.includes('off') ? 'off' : lower.includes('on') ? 'on' : 'toggle';
    actions.push({ tool: 'smart_home_control', args: { deviceId, action } });
  }

  const cveMatch = m.match(/\b(CVE-\d{4}-\d{4,})\b/i);
  if (cveMatch?.[1]) {
    actions.push({ tool: 'cve_lookup', args: { cveId: cveMatch[1].toUpperCase() } });
  }

  const remindMatch = m.match(/\bremind\s+me\s+(?:in\s+(\d+\s*(?:s|sec|m|min|h|hr))\s+)?(?:to\s+)?(.+)/i);
  if (remindMatch) {
    const rawDur = remindMatch[1]?.replace(/\s+/g, '') || '10m';
    const normDur = rawDur.replace(/sec/i, 's').replace(/min/i, 'm').replace(/hr/i, 'h');
    actions.push({
      tool: 'set_reminder',
      args: { title: remindMatch[2].trim(), schedule: `in:${normDur}`, kind: 'reminder' },
    });
  }

  if (mode === 'security' || mode === 'pentest' || mode === 'ethicalhacking') {
    const targetMatch = m.match(/\b((?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?|(?:[a-z0-9-]+\.)+[a-z]{2,})\b/i);
    if (targetMatch?.[1]) {
      actions.push({ tool: 'check_scope', args: { target: targetMatch[1] } });
    }
  }

  if (/\b(search\s+the\s+web|web\s+search|look\s+up\s+online)\b/i.test(lower)) {
    actions.push({ tool: 'web_search', args: { query: m } });
  }

  if (/\b(system\s+telemetry|system\s+health|runtime\s+metrics|cpu\s+load)\b/i.test(lower)) {
    actions.push({ tool: 'system_telemetry', args: {} });
  }

  // Open ports / listening sockets on the local host
  if (/\b(open\s*ports?|openports|listening\s+ports?|listening\s+sockets?|ports?\s+open)\b/i.test(lower)) {
    actions.push({ tool: 'net_connections', args: {} });
  }

  // Hostname / kernel / RAM quick diagnostics
  if (/\b(hostname|kernel\s+version|how\s+much\s+ram|memory\s+used|ram\s+used)\b/i.test(lower)) {
    actions.push({ tool: 'sys_info', args: {} });
    actions.push({ tool: 'sys_mem', args: {} });
  }

  // File system: scan / list / open folder
  const fsPathMatch = lower.match(/\b(?:in|at|on|of|for)\s+([^\s?"'<>|]+(?:\/[^\s?"'<>|]+)*)/);
  let fsTarget = fsPathMatch?.[1]?.replace(/[?.,!]+$/, '').trim() || '.';
  // If the target is a bare word without path separators, default to current dir
  if (!fsTarget.includes('/') && !fsTarget.startsWith('~') && !fsTarget.startsWith('.')) fsTarget = '.';
  if (
    /\b(scan|list|show|browse|explore)\b.*\b(file|folder|directory|files|folders|pc|computer|drive)\b/i.test(lower) ||
    /\b(list|show)\b.*\b(files|folders|contents)\b/i.test(lower)
  ) {
    actions.push({ tool: 'fs_scan_directory', args: { path: fsTarget || '.', depth: 2 } });
  }
  if (/\b(open|read|view)\b.*\b(file|document|txt|md|json|log)\b/i.test(lower) && fsTarget) {
    actions.push({ tool: 'fs_open_file', args: { path: fsTarget } });
  }
  if (/\b(create|make|new)\b.*\b(folder|directory)\b/i.test(lower) && fsTarget) {
    actions.push({ tool: 'fs_create_folder', args: { path: fsTarget } });
  }
  if (/\b(delete|remove|erase)\b.*\b(file|folder|directory)\b/i.test(lower) && fsTarget) {
    actions.push({ tool: 'fs_delete_item', args: { path: fsTarget, confirm: false } });
  }

  // Desktop windows: list open windows
  if (
    /\b(list|show|what|which)\b.*\b(window|windows|open|running)\b.*\b(app|application|window|windows)\b/i.test(lower) ||
    /\b(what|which)\b.*\b(window|windows)\b.*\b(open|running|active)\b/i.test(lower) ||
    /\b(open|active|running)\b.*\b(window|windows)\b/i.test(lower) ||
    /\b(window|windows)\b.*\b(by app|by application|grouped|tabs|software tabs)\b/i.test(lower)
  ) {
    actions.push({ tool: 'list_running_windows_by_app', args: {} });
  }

  // Voice toggle: show/hide processes, software, activities visualizations
  if (
    /\b(show|display|visible|open)\b.*\b(running\s+)?(processes|software|activities|system)\b/i.test(lower) ||
    /\b(hide|remove|invisible|close)\b.*\b(processes|software|activities|system)\b/i.test(lower)
  ) {
    actions.push({ tool: 'list_running_processes', args: {} });
  }

  // Direct OS app launcher: "open thunar", "open terminal", "close vlc", "increase volume", "take screenshot"
  const osAppMatch = lower.match(/\b(open|close|launch|start|run)\b\s+(?:the\s+)?(?:app\s+)?(?:called\s+)?([a-z0-9][a-z0-9\s\-]{1,30})/i);
  const osAppTarget = osAppMatch?.[2]?.trim();
  if (
    /\b(open|launch|start|run)\b.*\b(?:app|application|program|file manager|terminal|browser|media player|vlc|firefox|chrome|code|editor)\b/i.test(lower) &&
    osAppTarget
  ) {
    actions.push({ tool: 'os_app_launcher', args: { action: 'open', app: osAppTarget } });
  }
  if (/\b(close|quit|exit|kill)\b.*\b(app|application|program|vlc|firefox|chrome|code|thunar|terminal)\b/i.test(lower) && osAppTarget) {
    actions.push({ tool: 'os_app_launcher', args: { action: 'close', app: osAppTarget } });
  }
  if (/\b(increase|raise|up)\b.*\bvolume\b/i.test(lower)) {
    actions.push({ tool: 'os_app_launcher', args: { action: 'volume_up' } });
  }
  if (/\b(decrease|lower|down)\b.*\bvolume\b/i.test(lower)) {
    actions.push({ tool: 'os_app_launcher', args: { action: 'volume_down' } });
  }
  if (/\b(mute)\b(?:\s+(?:the\s+)?(?:sound|audio|volume))?/i.test(lower)) {
    actions.push({ tool: 'os_app_launcher', args: { action: 'mute' } });
  }
  if (/\b(unmute)\b(?:\s+(?:the\s+)?(?:sound|audio|volume))?/i.test(lower)) {
    actions.push({ tool: 'os_app_launcher', args: { action: 'unmute' } });
  }
  if (/\b(take|capture)\b.*\b(screenshot|screen)\b/i.test(lower)) {
    actions.push({ tool: 'os_app_launcher', args: { action: 'screenshot' } });
  }
  if (/\b(open|show)\b.*\b(downloads|documents|desktop|folder)\b/i.test(lower)) {
    const folderMatch = lower.match(/\b(downloads|documents|desktop|tmp|tmp|home)\b/i);
    const folderTarget = folderMatch?.[1]?.toLowerCase() || '.';
    actions.push({ tool: 'os_app_launcher', args: { action: 'open_folder', folder: folderTarget } });
  }

  if (
    /\b(list|show|what)\b.*\b(running|currently)\b.*\b(software|processes?|apps?|programs?)\b/i.test(lower) ||
    /\b(running|currently running)\b.*\b(software|processes?|apps?)\b/i.test(lower)
  ) {
    actions.push({ tool: 'list_running_processes', args: {} });
  }

  if (/\b(generate\s+(?:a\s+)?report|executive\s+brief)\b/i.test(lower)) {
    actions.push({ tool: 'generate_report', args: { topic: m } });
  }

  if (/\b(morning\s+brief|daily\s+brief|daily\s+digest|brief\s+me|today'?s\s+brief)\b/i.test(lower)) {
    actions.push({ tool: 'morning_brief', args: {} });
  } else if (/\b(weather|forecast|temperature|how\s+(?:hot|cold)|will\s+it\s+rain|मौसम)\b/i.test(lower)) {
    const cityMatch = m.match(/\b(?:in|at|for|of)\s+([A-Za-z][A-Za-z .'-]{1,30})/);
    const city = cityMatch?.[1]?.trim().replace(/[?.!]+$/, '');
    actions.push({ tool: 'weather', args: city ? { city } : {} });
  }

  if (/\b(list\s+(?:my\s+)?workspace\s+files|list\s+files)\b/i.test(lower)) {
    actions.push({ tool: 'file_list', args: {} });
  }

  // Research / AI-ML routes
  if (/\b(arxiv|papers?|preprints?|literature)\b/i.test(lower) && /\b(search|find|lookup|latest|recent|survey)\b/i.test(lower)) {
    const rawQuery = m
      .replace(/^.*?\b(?:search|find|lookup)\b\s*/i, '')
      .replace(/^arxiv\b\s*(?:for|about|on)?\s*/i, '')
      .replace(/\b(?:papers?|preprints?|literature)\b/gi, ' ')
      .replace(/\band\s+(?:summari[sz]e|explain|review)\b[\s\S]*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    actions.push({ tool: 'arxiv_search', args: { query: rawQuery || m } });
  }
  if (/\b(datasets?|hugging\s*face|training\s+data)\b/i.test(lower) && /\b(search|find|recommend|suggest)\b/i.test(lower)) {
    actions.push({ tool: 'dataset_search', args: { query: m } });
  }

  // Developer routes
  if (/\b(review\s+(?:this\s+)?code|code\s+review|security\s+review|audit\s+(?:this\s+)?code)\b/i.test(lower)) {
    actions.push({ tool: 'code_review', args: { code: m } });
  }
  if (/\b(scan\s+(?:the\s+)?(?:repo|repository|workspace)|repo\s+scan|project\s+overview)\b/i.test(lower)) {
    actions.push({ tool: 'repo_scan', args: {} });
  }
  if (/\b(secret\s+scan|scan\s+for\s+secrets|leaked\s+(?:keys|credentials))\b/i.test(lower)) {
    actions.push({ tool: 'secret_scan', args: {} });
  }
  if (/\b(run\s+(?:the\s+)?tests?|test\s+suite|npm\s+test|pytest)\b/i.test(lower)) {
    actions.push({ tool: 'run_tests', args: {} });
  }

  // Model Lab routes
  if (/\b(list|show)\b.*\b(eval|evaluation|model[- ]lab)\b.*\bsuites?\b/i.test(lower)) {
    actions.push({ tool: 'eval_list_suites', args: { includeRuns: true } });
  } else if (/\b(run|execute)\b.*\b(eval|evaluation|model[- ]lab)\b.*\bsuite\b/i.test(lower)) {
    const afterSuite = m.match(/\b(?:eval(?:uation)?|model\s+lab)\s+suite\s+["']?([^"'\n]+?)["']?$/i);
    const beforeSuite = m.match(/\b(?:run|execute)\s+(?:the\s+)?["']?(.+?)["']?\s+(?:eval(?:uation)?\s+)?suite\b/i);
    const suiteName = afterSuite?.[1]?.trim() || beforeSuite?.[1]?.trim() || '';
    actions.push({
      tool: 'eval_run_suite',
      args: suiteName && !/^(?:the|a|an)$/i.test(suiteName) ? { suiteName } : {},
    });
  }

  // Cybersecurity routes (all target tools still pass through the ROE gate)
  const targetMatch = m.match(/\b((?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?|(?:[a-z0-9-]+\.)+[a-z]{2,})\b/i);
  const target = targetMatch?.[1]?.trim();
  if (/\b(security\s+headers?|header\s+grade|hsts|csp)\b/i.test(lower)) {
    actions.push({ tool: 'security_headers', args: { url: target ? `https://${target}` : m } });
  }
  if (/\b(tls|certificate|cert\s+inspect|ssl\s+inspect)\b/i.test(lower)) {
    actions.push({ tool: 'tls_inspect', args: target ? { target } : {} });
  }
  if (/\b(dns\s+(?:recon|lookup|records?)|mx\s+records?|txt\s+records?)\b/i.test(lower)) {
    actions.push({ tool: 'dns_recon', args: target ? { target } : {} });
  }
  if (/\b(whois|rdap|ip\s+intel|domain\s+intel)\b/i.test(lower)) {
    actions.push({ tool: 'ip_intel', args: target ? { target } : {} });
  }
  if (/\b(port\s+scan|scan\s+ports?|open\s+ports?)\b/i.test(lower)) {
    const portsMatch = m.match(/\bports?\s*[:=]?\s*([0-9,\-\s]+)/i);
    actions.push({ tool: 'port_scan', args: target ? { target, ports: portsMatch?.[1]?.trim() } : {} });
  }
  if (/\b(network\s+monitor|monitor\s+(?:the\s+)?(?:host|network|uptime)|latency\s+monitor)\b/i.test(lower)) {
    actions.push({ tool: 'network_monitor', args: target ? { target } : {} });
  }
  if (/\b(extract\s+iocs?|ioc\s+extract|indicators?\s+of\s+compromise)\b/i.test(lower)) {
    actions.push({ tool: 'ioc_extract', args: { text: m } });
  }
  if (/\b(analy[sz]e\s+(?:these\s+)?logs?|log\s+analysis|failed\s+logins?)\b/i.test(lower)) {
    actions.push({ tool: 'log_analyze', args: { text: m } });
  }
  if (/\b(threat\s+model|stride|attack\s+surface)\b/i.test(lower)) {
    actions.push({ tool: 'threat_model', args: { description: m } });
  }
  if (/\b(pentest\s+plan|penetration\s+test\s+plan|test\s+plan\s+for|owasp\s+checklist)\b/i.test(lower)) {
    const typeMatch = lower.match(/\b(web|api|network|cloud|mobile|llm)\b/);
    actions.push({ tool: 'pentest_plan', args: { targetType: typeMatch?.[1] ?? 'web', target: target ?? '' } });
  }
  if (/\b(password\s+(?:audit|strength|check)|how\s+strong\s+is\s+this\s+password)\b/i.test(lower)) {
    const pw = m.match(/password\s*[:=]\s*(\S+)/i)?.[1] ?? '';
    if (pw) actions.push({ tool: 'password_audit', args: { password: pw } });
  }

  /*=============================================================================
    SYSTEM / PROCESS / NETWORK CONTROL
  ============================================================================*/
  if (
    /\b(list|show|ps|processes)\b/i.test(lower) &&
    /\b(process|running|task|top)\b/i.test(lower)
  ) {
    actions.push({ tool: 'ps_list', args: {} });
  }
  if (/\b(kill|terminate|stop)\b.*\b(pid|process)\b/i.test(lower)) {
    const pidMatch = lower.match(/\b(pid\s+)?(\d+)\b/);
    if (pidMatch?.[2]) {
      actions.push({ tool: 'ps_kill', args: { pid: Number(pidMatch[2]) } });
    }
  }
  if (/\b(pause|suspend|stop)\b.*\b(pid|process)\b/i.test(lower)) {
    const pidMatch = lower.match(/\b(\d+)\b/);
    if (pidMatch?.[1]) {
      actions.push({ tool: 'ps_pause', args: { pid: Number(pidMatch[1]) } });
    }
  }
  if (/\b(resume|cont|unpause)\b.*\b(pid|process)\b/i.test(lower)) {
    const pidMatch = lower.match(/\b(\d+)\b/);
    if (pidMatch?.[1]) {
      actions.push({ tool: 'ps_resume', args: { pid: Number(pidMatch[1]) } });
    }
  }

  // Network interfaces & routing
  if (/\b(ifconfig|ip\s+addr|network\s+interfaces|net\s+interfaces)\b/i.test(lower)) {
    actions.push({ tool: 'net_ifconfig', args: {} });
  }
  if (/\b(route|routing\s+table|ip\s+route)\b/i.test(lower)) {
    actions.push({ tool: 'net_routes', args: {} });
  }
  if (/\b(netstat|connections|listening\s+ports|open\s+ports|ss\s+-tulnp)\b/i.test(lower)) {
    actions.push({ tool: 'net_connections', args: {} });
  }
  if (/\b(ping)\b/i.test(lower)) {
    const targetMatch = lower.match(/\bping\s+(.+)/i);
    if (targetMatch?.[1]) {
      actions.push({ tool: 'net_ping', args: { target: targetMatch[1].trim() } });
    }
  }
  if (/\b(traceroute|tracepath)\b/i.test(lower)) {
    const targetMatch = lower.match(/\b(?:traceroute|tracepath)\s+(.+)/i);
    if (targetMatch?.[1]) {
      actions.push({ tool: 'net_traceroute', args: { target: targetMatch[1].trim() } });
    }
  }
  if (/\b(port\s+check|check\s+port|port\s+scan)\b/i.test(lower)) {
    const targetMatch = lower.match(/\b(?:target\s+)?(.+)\b/);
    const portMatch = lower.match(/\bport\s+(\d+)\b/i);
    if (targetMatch?.[1] && portMatch?.[1]) {
      actions.push({ tool: 'net_port_check', args: { target: targetMatch[1].trim(), port: Number(portMatch[1]) } });
    }
  }

  // System info & monitoring
  if (/\b(system\s+info|system\s+info|host\s+info|machine\s+info|uname)\b/i.test(lower)) {
    actions.push({ tool: 'sys_info', args: {} });
  }
  if (/\b(system\s+services|systemctl|running\s+services)\b/i.test(lower)) {
    actions.push({ tool: 'sys_services', args: {} });
  }
  if (/\b(disk\s+usage|df|filesystem\s+usage|disk\s+space)\b/i.test(lower)) {
    actions.push({ tool: 'sys_disk', args: {} });
  }
  if (/\b(mounts|mounted\s+filesystems)\b/i.test(lower)) {
    actions.push({ tool: 'sys_mounts', args: {} });
  }
  if (/\b(dmesg|kernel\s+log|ring\s+buffer)\b/i.test(lower)) {
    actions.push({ tool: 'sys_dmesg', args: {} });
  }
  if (/\b(cpu\s+usage|cpu\s+load|processor\s+usage)\b/i.test(lower)) {
    actions.push({ tool: 'sys_cpu', args: {} });
  }
  if (/\b(memory\s+usage|mem\s+usage|ram\s+usage)\b/i.test(lower)) {
    actions.push({ tool: 'sys_mem', args: {} });
  }
  if (/\b(load\s+average|load\s+avg)\b/i.test(lower)) {
    actions.push({ tool: 'sys_load', args: {} });
  }
  if (/\b(uptime|system\s+uptime)\b/i.test(lower)) {
    actions.push({ tool: 'sys_uptime', args: {} });
  }
  if (/\b(bandwidth|network\s+traffic|net\s+traffic|interface\s+traffic)\b/i.test(lower)) {
    const ifaceMatch = lower.match(/\b(interface\s+)?(\w+)\b/i);
    actions.push({ tool: 'net_bandwidth', args: { interface: ifaceMatch?.[2] || 'eth0' } });
  }

  /*=============================================================================
    RESEARCHER / AI-ML / PROJECTS / CODING
  ============================================================================*/
  if (/\b(hugging\s*face|hf\s+models|model\s+search)\b/i.test(lower) && /\b(search|find|lookup)\b/i.test(lower)) {
    const rawQuery = m.replace(/^.*?\b(?:search|find|lookup)\b\s*/i, '').replace(/^hugging\s*face\s*/i, '').trim();
    actions.push({ tool: 'huggingface_search', args: { query: rawQuery || m } });
  }
  if (/\b(training\s+(?:cost|time|estimate)|ml\s+training|ai\s+training\s+cost|gpu\s+training)\b/i.test(lower)) {
    actions.push({ tool: 'training_calculator', args: { params: {} } });
  }
  if (/\b(deep\s+code\s+review|advanced\s+code\s+review|security\s+code\s+review|code\s+audit)\b/i.test(lower)) {
    const codeMatch = m.replace(/^.*?(?:review|audit)\b\s*/i, '').trim();
    actions.push({ tool: 'code_review_advanced', args: { code: codeMatch || m } });
  }

  /*=============================================================================
    CYBERSECURITY / PENETRATION TESTING / FORENSICS / ETHICAL HACKING
  ============================================================================*/
  if (/\b(whois|rdap|domain\s+whois|ip\s+whois)\b/i.test(lower)) {
    const targetMatch = lower.match(/\b(?:whois|rdap)\s+(.+)/i);
    if (targetMatch?.[1]) {
      actions.push({ tool: 'whois_lookup', args: { target: targetMatch[1].trim() } });
    }
  }
  if (/\b(file\s+hash|hash\s+file|checksum|file\s+digest)\b/i.test(lower)) {
    const pathMatch = lower.match(/\b(?:file\s+hash|hash\s+file|checksum|file\s+digest)\s+(.+)/i);
    if (pathMatch?.[1]) {
      actions.push({ tool: 'file_hash', args: { path: pathMatch[1].trim() } });
    }
  }
  if (/\b(file\s+entropy|entropy\s+analysis)\b/i.test(lower)) {
    const pathMatch = lower.match(/\b(?:file\s+entropy|entropy\s+analysis)\s+(.+)/i);
    if (pathMatch?.[1]) {
      actions.push({ tool: 'file_entropy', args: { path: pathMatch[1].trim() } });
    }
  }
  if (/\b(strings|extract\s+strings)\b/i.test(lower)) {
    const pathMatch = lower.match(/\b(?:strings|extract\s+strings)\s+(.+)/i);
    if (pathMatch?.[1]) {
      actions.push({ tool: 'strings_extract', args: { path: pathMatch[1].trim() } });
    }
  }
  if (/\b(file\s+password|password\s+strength|check\s+password)\b/i.test(lower)) {
    const pwMatch = m.match(/password\s*[:=]\s*(\S+)/i);
    if (pwMatch?.[1]) {
      actions.push({ tool: 'password_strength', args: { password: pwMatch[1] } });
    }
  }
  if (/\b(hash\s+identify|identify\s+hash|what\s+hash)\b/i.test(lower)) {
    const hashMatch = lower.match(/\b(?:hash\s+identify|identify\s+hash|what\s+hash)\s+([a-fA-F0-9+\/=]+)/i);
    if (hashMatch?.[1]) {
      actions.push({ tool: 'hash_identify', args: { hash: hashMatch[1] } });
    }
  }

  // Specialist agent fallbacks: when a domain specialist is active and the user asks a
  // general health/status question without naming a specific metric, gather a baseline.
  if (actions.length === 0 && mode === 'monitoring' && /\b(health|status|monitor|diagnos|performance|slow|lag|ok|okay)\b/i.test(lower)) {
    actions.push({ tool: 'sys_info', args: {} });
    actions.push({ tool: 'sys_cpu', args: {} });
    actions.push({ tool: 'sys_mem', args: {} });
    actions.push({ tool: 'sys_load', args: {} });
  }
  if (
    actions.length === 0 &&
    (mode === 'pentest' || mode === 'ethicalhacking') &&
    /\b(recon|enumerate|assess|audit|test|inspect|check)\b/i.test(lower)
  ) {
    const targetMatch = m.match(/\b((?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?|(?:[a-z0-9-]+\.)+[a-z]{2,})\b/i);
    if (targetMatch?.[1]) {
      actions.push({ tool: 'check_scope', args: { target: targetMatch[1] } });
      actions.push({ tool: 'dns_recon', args: { target: targetMatch[1] } });
    }
  }

  return actions;
}

function isSimpleGreetingOrStatus(message: string): boolean {
  const m = message.trim().toLowerCase();
  if (/^(hi|hello|hey|namaste|नमस्ते|good\s+(morning|afternoon|evening)|thanks|thank\s+you)(\s+aura)?[!.]*$/i.test(m)) {
    return true;
  }
  if (
    /^(developer|researcher|security|general|aiml|projects|pentest|monitoring|forensics|ethicalhacking|coding)\s+status\s+check$/i.test(m)
  ) {
    return true;
  }
  return false;
}

async function runEndpointToolLoop(
  endpoint: AiEndpoint,
  baseMessages: Array<Record<string, unknown>>,
  callbacks: LoopCallbacks,
  userId: string,
  executionAuthorized = true
): Promise<{ text: string | null; executedTools: boolean }> {
  const messages = baseMessages.map((m) => ({ ...m }));
  const openAiTools = getToolDescriptors(userId).map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));

  let executedTools = false;
  try {
    for (let iter = 0; iter < 5; iter++) {
      const res = await fetch(`${endpoint.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(endpoint.apiKey ? { Authorization: `Bearer ${endpoint.apiKey}` } : {}),
        },
        body: JSON.stringify({ model: endpoint.model, messages, tools: openAiTools, temperature: 0.4 }),
        signal: AbortSignal.timeout(25000),
      });

      if (!res.ok) {
        console.warn(`[LLM] ${endpoint.provider} (${endpoint.model}) returned HTTP ${res.status}`);
        if ([400, 401, 402, 403, 404, 410, 429].includes(res.status)) {
          tripEndpointCircuit(endpoint);
        }
        return { text: null, executedTools };
      }
      clearEndpointCircuit(endpoint);
      const json = (await res.json()) as {
        choices?: Array<{
          message?: {
            content?: string | null;
            tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
          };
        }>;
      };

      const msg = json.choices?.[0]?.message;
      if (!msg) return { text: null, executedTools };

      if (msg.tool_calls && msg.tool_calls.length > 0) {
        executedTools = true;
        messages.push({ role: 'assistant', content: msg.content || '', tool_calls: msg.tool_calls });
        for (const tc of msg.tool_calls) {
          let parsedArgs: Record<string, unknown> = {};
          try {
            parsedArgs = JSON.parse(tc.function.arguments || '{}');
          } catch {
            parsedArgs = {};
          }
          callbacks.onToolCall(tc.function.name, parsedArgs);
          const toolRes = await executeTool(tc.function.name, parsedArgs, 'chat', userId, {
            executionAuthorized,
          });
          callbacks.onToolResult(tc.function.name, toolRes);
          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: redactSensitiveOutput(JSON.stringify(toolRes)).sanitized,
          });
        }
        continue;
      }

      // Reasoning models can return empty content when they hit the token cap before answering.
      if (!msg.content || !msg.content.trim()) {
        console.warn(`[LLM] ${endpoint.provider} (${endpoint.model}) returned an empty answer`);
        return { text: null, executedTools };
      }

      const cleanedThink = stripThinkBlocks(msg.content);
      const { cleaned: withoutTags, companionMode, customPersona } = extractAndStripBehaviorTags(cleanedThink);
      if (companionMode !== undefined || customPersona !== undefined) {
        const patch: Partial<AuraSettings> = {};
        if (companionMode !== undefined) patch.companionMode = companionMode;
        if (customPersona !== undefined) patch.customPersona = customPersona;
        updateSettings(userId, patch);
        invalidateUserPromptCache(userId);
      }
      const { sanitized: finalText } = redactSensitiveOutput(withoutTags);
      for (const word of finalText.split(/(\s+)/)) {
        if (word) callbacks.onToken(word);
      }
      return { text: finalText, executedTools };
    }

    const handoff = 'I reached the 5-step tool loop limit and stopped cleanly so I do not guess. Here is what was completed so far.';
    callbacks.onToken(handoff);
    return { text: handoff, executedTools };
  } catch (err) {
    console.warn(
      `[LLM] ${endpoint.provider} (${endpoint.model}) request failed:`,
      err instanceof Error ? err.message : err
    );
    return { text: null, executedTools };
  }
}

async function tryExternalLlm(
  message: string,
  history: Array<{ role: string; content: string }>,
  settings: AuraSettings,
  savedMemories: MemoryNode[],
  globalMemories: MemoryNode[],
  kbHits: KbSearchHit[],
  callbacks: LoopCallbacks,
  userId = 'default',
  executionAuthorized = true
): Promise<string | null> {
  const endpoints = (await resolveAiEndpoints(settings)).filter((ep) => !isEndpointCircuitOpen(ep));
  if (endpoints.length === 0) return null;

  // Use prompt cache for the stable prefix (system prompt + memories + KB)
  const prefixResult = await getOrComputePromptPrefix(userId, {
    mode: settings.mode,
    tone: settings.tone,
    language: settings.language,
    companionMode: settings.companionMode ?? 'none',
    customPersona: settings.customPersona ?? '',
  }, async () => {
    const systemPrompt = buildPersonaPrompt({
      mode: settings.mode,
      tone: settings.tone,
      language: settings.language,
      companionMode: settings.companionMode ?? 'none',
      customPersona: settings.customPersona ?? '',
    });

    const contextBlocks: string[] = [systemPrompt];
    if (savedMemories.length > 0) {
      contextBlocks.push(
        fenceRetrievedData(
          'saved_memory',
          savedMemories.map((m) => `[${m.category}] ${m.content}`).join('\n')
        )
      );
    }
    if (globalMemories.length > 0) {
      contextBlocks.push(
        fenceRetrievedData(
          'global_memory',
          globalMemories.map((m) => `[${m.category}] ${m.content}`).join('\n')
        )
      );
    }
    if (kbHits.length > 0) {
      contextBlocks.push(
        fenceRetrievedData(
          'knowledge_base',
          kbHits.map((h) => `[${h.filename} | score=${h.score}]\n${h.chunkText}`).join('\n\n')
        )
      );
    }
    contextBlocks.push(
      'Resolution order: Check saved_memory, global_memory, and knowledge_base first. If the answer is not present there, call `web_search` for current/factual web knowledge or answer from general reasoning.'
    );
    return contextBlocks.join('\n\n');
  });

  const baseMessages: Array<Record<string, unknown>> = [
    { role: 'system', content: prefixResult.prefix },
    ...history.slice(-8).map((h) => ({ role: h.role, content: h.content })),
    { role: 'user', content: message },
  ];

  // Report cache status
  callbacks.onCacheStatus?.(prefixResult.cached);

  // Try providers in order; in auto mode a failing provider falls through to the next one.
  const startedAt = Date.now();
  for (const endpoint of endpoints) {
    if (Date.now() - startedAt > 45000) break;
    const { text, executedTools } = await runEndpointToolLoop(
      endpoint,
      baseMessages,
      callbacks,
      userId,
      executionAuthorized
    );
    if (text !== null) return text;
    if (executedTools) return null;
  }
  return null;
}

export async function runAgentLoop(
  message: string,
  history: Array<{ role: string; content: string }>,
  settings: AuraSettings,
  sessionId: string,
  callbacks: LoopCallbacks,
  userId = 'default',
  options: { executionAuthorized?: boolean } = {}
): Promise<string> {
  // When the caller lacks a verified voice/face session, only read-only Tier-0
  // tools run; Tier 1+ calls return an explicit verification-required result.
  const executionAuthorized = options.executionAuthorized !== false;
  const profileId = settings.activeVoiceProfileId || 'default';

  // Detect any-language companion / custom persona switch request
  let activeSettings = settings;
  const behaviorChange = detectBehaviorChangeRequest(message);
  if (behaviorChange.matched) {
    const patch: Partial<AuraSettings> = {};
    if (behaviorChange.companionMode !== undefined) patch.companionMode = behaviorChange.companionMode;
    if (behaviorChange.customPersona !== undefined) patch.customPersona = behaviorChange.customPersona;
    activeSettings = updateSettings(userId, patch);
    invalidateUserPromptCache(userId);
  }

  // Perception: Saved Memory + Global Memory + Knowledge Base
  const savedMemories = listMemories(profileId, false).slice(0, 20);
  const globalMemories = listMemories('global', false).slice(0, 20);
  const memoryMatches = searchMemoriesCombined(message, profileId);
  const kbHits = searchKb(message, 4);
  if (kbHits.length > 0) {
    callbacks.onCitation(kbHits);
  }

  // Tier 1-4 AI Path: Try any configured/detected AI provider (with Saved + Global + KB context & web_search tool)
  // Simple greetings and "<mode> status check" are answered deterministically without an AI call.
  const externalReply = isSimpleGreetingOrStatus(message)
    ? null
    : await tryExternalLlm(
        message,
        history,
        activeSettings,
        savedMemories,
        globalMemories,
        kbHits,
        callbacks,
        userId,
        executionAuthorized
      );
  if (externalReply !== null) {
    return externalReply;
  }

  if (behaviorChange.matched && behaviorChange.ack) {
    for (const word of behaviorChange.ack.split(/(\s+)/)) {
      if (word) callbacks.onToken(word);
    }
    return behaviorChange.ack;
  }

  // Deterministic Local + Saved/Global Memory + KB + Web Fallback Path
  const plan = detectLocalToolPlan(message, activeSettings.mode);
  const toolOutputs: Array<{ tool: string; result: unknown }> = [];

  for (const step of plan) {
    callbacks.onToolCall(step.tool, step.args);
    const res = await executeTool(step.tool, step.args, sessionId, userId, { executionAuthorized });
    callbacks.onToolResult(step.tool, res);
    toolOutputs.push({ tool: step.tool, result: res });
  }

  const isHi = settings.language === 'hi';
  const lines: string[] = [];

  const lower = message.toLowerCase();

  if (toolOutputs.length > 0) {
    for (const item of toolOutputs) {
      const r = item.result as { ok: boolean; data?: Record<string, unknown>; error?: string };
      if (!r.ok) {
        lines.push(`Tool \`${item.tool}\` reported: ${r.error}`);
        continue;
      }
      if (item.tool === 'get_time') {
        const formatted = String(r.data?.formatted ?? '');
        lines.push(isHi ? `अभी का समय है: ${formatted}।` : `The current time is ${formatted}.`);
      } else if (item.tool === 'calculator') {
        lines.push(`${r.data?.expression} = **${r.data?.value}**`);
      } else if (item.tool === 'remember_fact') {
        const scopeLabel = (r.data as { scope?: string })?.scope === 'global' ? 'global memory' : 'living memory';
        lines.push(
          isHi
            ? `मैंने यह याद रख लिया है: "${(r.data as { content?: string })?.content}"।`
            : `Noted in your ${scopeLabel}: "${(r.data as { content?: string })?.content}".`
        );
      } else if (item.tool === 'recall_memory') {
        const mems = (r.data?.memories as Array<{ content: string; category: string; profileId: string }>) || [];
        lines.push(
          mems.length > 0
            ? `Here is what I remember (${mems.length} node${mems.length > 1 ? 's' : ''}):\n` +
            mems
              .map((m) => `- [${m.profileId === 'global' ? 'global' : 'saved'}:${m.category}] ${m.content}`)
              .join('\n')
            : 'Your saved and global memory networks have no stored facts yet.'
        );
      } else if (item.tool === 'smart_home_control') {
        lines.push(`Updated **${r.data?.name}**: \`${JSON.stringify(r.data?.state)}\``);
      } else if (item.tool === 'check_scope') {
        const inScope = Boolean(r.data?.inScope);
        lines.push(
          inScope
            ? `ROE Scope Check: **IN SCOPE** — ${r.data?.reason}`
            : `ROE Scope Check: **OUT OF SCOPE (Refused)** — ${r.data?.reason}`
        );
      } else if (item.tool === 'cve_lookup') {
        lines.push(`**${r.data?.cveId}**: ${r.data?.description}`);
      } else if (item.tool === 'set_reminder') {
        lines.push(`Scheduled task **${r.data?.title}** (next run: ${r.data?.nextRunAt}).`);
      } else if (item.tool === 'system_telemetry') {
        lines.push(
          `System Telemetry (${r.data?.platform}, Node ${r.data?.nodeVersion}): memory ${r.data?.memoryUsedPct}% used, 1m load ${r.data?.loadAvg1m}.`
        );
      } else if (item.tool === 'list_running_processes') {
        const data = r.data as {
          hostname?: string;
          runningProcesses: Array<{ pid: number; label: string; appKey?: string; cpuPct: number; rssMb: number; user: string; state: string }>;
          software: Array<{ label: string; category: string; instances: number; cpuPct: number; rssMb: number; impact: string }>;
          visibleProcessCount: number;
          liveProcessCount: number;
        };
        const procs = data.runningProcesses || [];
        if (procs.length === 0) {
          lines.push(`No actively running processes detected right now on ${data.hostname ?? 'this machine'}.`);
        } else {
          lines.push(`Currently running on ${data.hostname ?? 'this machine'} (${procs.length} of ${data.liveProcessCount} live processes shown):`);
          lines.push(
            ...procs.map((p) => `- ${p.label} (PID ${p.pid}) · ${p.cpuPct ?? 0}% CPU · ${p.rssMb} MB · ${p.state}`)
          );
        }
      } else if (item.tool === 'list_running_windows') {
        const data = r.data as { windows?: Array<{ id: number; name: string; appId: string; focused: boolean }>; count?: number; message?: string } || {};
        const wins = data.windows || [];
        if (wins.length === 0) {
          lines.push(`No open windows detected right now.`);
        } else {
          const focused = wins.filter((w) => w.focused);
          lines.push(`${data.count ?? wins.length} open window${wins.length === 1 ? '' : 's'}${focused.length ? ` (focused: ${focused.map((w) => w.name).join(', ')})` : ''}:`);
          lines.push(
            ...wins.map((w) => `- ${w.focused ? '* ' : ''}${w.name}${w.appId ? ` (${w.appId})` : ''}`)
          );
        }
      } else if (item.tool === 'list_running_windows_by_app') {
        const data = r.data as { apps?: Array<{ appId: string; appName: string; windows: Array<{ id: number; name: string; appId: string; focused: boolean }>; focused: boolean }>; count?: number; message?: string } || {};
        const apps = data.apps || [];
        if (apps.length === 0) {
          lines.push(`No applications with open windows detected right now.`);
        } else {
          lines.push(`${apps.length} application${apps.length === 1 ? '' : 's'} with open windows:`);
          for (const app of apps) {
            const focusedWin = app.windows.find((w) => w.focused);
            lines.push(`• ${app.appName}${app.focused ? ' (focused)' : ''} — ${app.windows.length} window${app.windows.length === 1 ? '' : 's'}${focusedWin ? ` · active: ${focusedWin.name}` : ''}`);
            for (const w of app.windows.slice(0, 6)) {
              lines.push(`  - ${w.focused ? '* ' : ''}${w.name}`);
            }
            if (app.windows.length > 6) lines.push(`    …and ${app.windows.length - 6} more`);
          }
        }
      } else if (item.tool === 'fs_list_roots') {
        const data = r.data as { roots?: string[]; cwd?: string; home?: string } || {};
        lines.push(
          `Accessible locations:\n${(data.roots || []).map((r) => `- ${r}`).join('\n')}\nCurrent: ${data.cwd ?? '—'} · Home: ${data.home ?? '—'}`
        );
      } else if (item.tool === 'os_app_launcher') {
        const data = r.data as { action?: string; app?: string; folder?: string; screenshotPath?: string; message?: string } || {};
        if (!r.ok) {
          lines.push(`OS action "${data.action}" failed: ${String(r.error ?? 'unknown error')}.`);
        } else if (data.action === 'screenshot') {
          lines.push(`Screenshot captured: ${data.screenshotPath || 'saved'}.`);
        } else if (data.action === 'open_folder') {
          lines.push(`Opening folder: ${data.folder || 'current directory'}.`);
        } else {
          lines.push(`OS action "${data.action}"${data.app ? ` on ${data.app}` : ''} completed: ${data.message || 'done'}.`);
        }
      } else if (item.tool === 'fs_scan_directory') {
        const data = r.data as {
          absPath?: string;
          depth?: number;
          entryCount?: number;
          truncated?: boolean;
          entries?: Array<{ name: string; type: 'file' | 'directory' | 'symlink'; size: number; depth: number; extension: string | null }>;
        } || {};
        const entries = data.entries || [];
        if (entries.length === 0) {
          lines.push(`No files or folders found in ${data.absPath ?? 'the scanned location'}.`);
        } else {
          const dirs = entries.filter((e) => e.type === 'directory');
          const files = entries.filter((e) => e.type === 'file');
          lines.push(`Scan of ${data.absPath ?? 'location'} (depth ${data.depth ?? 0}): ${dirs.length} folders, ${files.length} files${data.truncated ? ' (truncated)' : ''}.`);
          lines.push(
            ...entries
              .slice(0, 40)
              .map((e) => {
                const indent = '  '.repeat(Math.min(e.depth, 3));
                const icon = e.type === 'directory' ? '📁' : '📄';
                return `${indent}${icon} ${e.name}${e.size ? ` · ${e.size} B` : ''}`;
              })
              .join('\n')
          );
          if (entries.length > 40) lines.push(`...and ${entries.length - 40} more.`);
        }
      } else if (item.tool === 'fs_open_file') {
        const data = r.data as { absPath?: string; content?: string; size?: number; mime?: string | null } || {};
        if (!r.ok) {
          lines.push(`Could not open ${data.absPath ?? 'file'}: ${String(r.error ?? 'unknown error')}.`);
        } else {
          lines.push(`**${path.basename(data.absPath ?? 'file')}** (${data.size ?? 0} bytes)\n\n${String(data.content ?? '').slice(0, 3000)}`);
        }
      } else if (item.tool === 'fs_create_folder') {
        if (!r.ok) {
          lines.push(`Could not create folder: ${String(r.error ?? 'unknown error')}.`);
        } else {
          lines.push(`Folder created: ${String(r.data?.absPath ?? '')}`);
        }
      } else if (item.tool === 'fs_delete_item') {
        if (!r.ok) {
          if (r.error === 'confirmation_required') {
            lines.push(`I won't delete "${String(r.data?.absPath ?? '')}" without explicit confirmation. Say "confirm delete <path>" to proceed.`);
          } else {
            lines.push(`Could not delete: ${String(r.error ?? 'unknown error')}.`);
          }
        } else {
          lines.push(`Deleted: ${String(r.data?.absPath ?? '')}`);
        }
      } else if (item.tool === 'generate_report') {
        lines.push(String(r.data?.reportMd ?? 'Report generated.'));
      } else if (item.tool === 'net_connections') {
        const conns = (r.data?.connections as string[][]) || [];
        const rows = conns.slice(1, 35).map((cols) => `- ${cols.join(' ')}`);
        lines.push(
          rows.length > 0
            ? `Listening ports & active sockets (${r.data?.count ?? rows.length}):\n${rows.join('\n')}`
            : 'No listening ports or active sockets reported.'
        );
      } else if (item.tool === 'sys_info') {
        const d = r.data as Record<string, unknown> | undefined;
        lines.push(
          `Host: ${String(d?.hostname ?? 'unknown')} · OS: ${String(d?.platform ?? 'linux')} ${String(d?.release ?? '')} (${String(d?.arch ?? '')})`
        );
      } else if (item.tool === 'sys_mem') {
        const d = r.data as Record<string, unknown> | undefined;
        lines.push(
          `Memory: ${String(d?.usedGb ?? '?')} / ${String(d?.totalGb ?? '?')} GB (${String(d?.usedPct ?? '?')}% used)`
        );
      } else if (item.tool === 'web_search') {
        const results = (r.data?.results as Array<{ title: string; snippet: string; url: string; source?: string }>) || [];
        lines.push(
          results
            .map((hit) => `- **${hit.title}**${hit.source ? ` (${hit.source})` : ''}: ${hit.snippet}${hit.url ? ` [${hit.url}]` : ''}`)
            .join('\n')
        );
      } else if (item.tool === 'weather') {
        const w = r.data as {
          location?: { name?: string; region?: string; country?: string };
          current?: Record<string, unknown>;
          forecast?: Array<Record<string, unknown>>;
        };
        const c = w.current ?? {};
        const place = [w.location?.name, w.location?.region, w.location?.country].filter(Boolean).join(', ');
        const forecastLines = (w.forecast ?? [])
          .map((f) => `- ${f.date}: ${f.condition}, ${f.minC}°C – ${f.maxC}°C, rain ${f.rainChancePct ?? 0}%`)
          .join('\n');
        lines.push(
          `Weather for **${place}**: ${c.temperatureC}°C (feels ${c.feelsLikeC}°C), ${c.condition}, humidity ${c.humidityPct}%, wind ${c.windKph} kph.\n${forecastLines}`
        );
      } else if (item.tool === 'morning_brief') {
        lines.push(String(r.data?.markdown ?? 'Daily brief generated.'));
      } else if (item.tool === 'file_list') {
        const entries = (r.data?.entries as Array<{ name: string; type: string }>) || [];
        lines.push(
          entries.length > 0
            ? `Workspace files:\n${entries.map((e) => `- ${e.name} (${e.type})`).join('\n')}`
            : 'Workspace is empty.'
        );
      } else if (item.tool === 'file_read') {
        lines.push(`**${r.data?.path}**\n\n${String(r.data?.content ?? '').slice(0, 2000)}`);
      } else if (item.tool === 'fetch_url') {
        lines.push(`**${r.data?.title || r.data?.url}**\n\n${String(r.data?.text ?? '').slice(0, 2000)}`);
      } else if (item.tool === 'run_workflow') {
        lines.push(String(r.data?.output ?? 'Workflow completed.'));
      } else if (item.tool === 'eval_list_suites') {
        const data = r.data as {
          suites?: Array<{ id: string; name: string; caseCount: number }>;
          runs?: Array<{ id: string; suiteName: string; status: string; passedCalls: number; totalCalls: number; passRate: number; estimatedCostUsd: number }>;
        } || {};
        const suites = data.suites || [];
        const runs = data.runs || [];
        lines.push(
          suites.length
            ? `Model Lab suites (${suites.length}):\n${suites.map((s) => `- ${s.name} (${s.caseCount} cases) · \`${s.id}\``).join('\n')}`
            : 'No Model Lab eval suites yet.'
        );
        if (runs.length) {
          lines.push(
            `\nRecent eval runs:\n${runs
              .map(
                (run) =>
                  `- ${run.suiteName}: ${run.passedCalls}/${run.totalCalls} passed (${(run.passRate * 100).toFixed(0)}%) · $${run.estimatedCostUsd.toFixed(5)} · ${run.status}`
              )
              .join('\n')}`
          );
        }
      } else if (item.tool === 'eval_run_suite') {
        const data = r.data as {
          runId?: string;
          suiteName?: string;
          status?: string;
          passedCalls?: number;
          failedCalls?: number;
          totalCalls?: number;
          plannedCalls?: number;
          passRate?: number;
          estimatedCostUsd?: number;
          avgLatencyMs?: number;
          error?: string;
          targets?: Array<{ label: string; passed: number; total: number }>;
        } || {};
        if (!r.ok) {
          lines.push(`Model Lab eval failed: ${String(r.error ?? 'unknown error')}`);
        } else {
          lines.push(
            `Model Lab run **${data.runId}** for "${data.suiteName}": ${data.passedCalls}/${data.totalCalls} passed (${((data.passRate ?? 0) * 100).toFixed(0)}%), ${data.totalCalls}/${data.plannedCalls} evaluations · est. $${(data.estimatedCostUsd ?? 0).toFixed(5)} · ${data.avgLatencyMs ?? 0} ms avg · ${data.status}${data.error ? ` — ${data.error}` : ''}`
          );
          const targets = data.targets || [];
          if (targets.length) {
            lines.push(targets.map((t) => `- ${t.label}: ${t.passed}/${t.total} passed`).join('\n'));
          }
        }
      } else if (item.tool === 'eval_compare_runs') {
        const data = r.data as {
          delta?: { passRate: number; avgLatencyMs: number; estimatedCostUsd: number };
          baseline?: { passRate: number; id: string };
          candidate?: { passRate: number; id: string };
          cases?: Array<{ status: string }>;
        } || {};
        if (!r.ok) {
          lines.push(`Model Lab compare failed: ${String(r.error ?? 'unknown error')}`);
        } else {
          const d = data.delta ?? { passRate: 0, avgLatencyMs: 0, estimatedCostUsd: 0 };
          const regressions = (data.cases || []).filter((c) => c.status === 'regressed').length;
          const improvements = (data.cases || []).filter((c) => c.status === 'improved').length;
          lines.push(
            `Model Lab comparison: pass rate ${((data.baseline?.passRate ?? 0) * 100).toFixed(1)}% → ${((data.candidate?.passRate ?? 0) * 100).toFixed(1)}% (${d.passRate >= 0 ? '+' : ''}${(d.passRate * 100).toFixed(1)} pts), latency ${d.avgLatencyMs >= 0 ? '+' : ''}${d.avgLatencyMs} ms, cost ${d.estimatedCostUsd >= 0 ? '+' : ''}$${d.estimatedCostUsd.toFixed(5)}. ${improvements} improved, ${regressions} regressed.`
          );
        }
      } else if (item.tool === 'think') {
        // scratchpad only, no user-facing line
      } else if (r.data && typeof (r.data as { output?: unknown }).output === 'string') {
        lines.push(String((r.data as { output?: unknown }).output));
      } else if (r.data && typeof (r.data as { result?: unknown }).result !== 'undefined') {
        const val = (r.data as { result?: unknown }).result;
        lines.push(typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val));
      } else {
        lines.push(`\`${item.tool}\` completed.`);
      }
    }
  } else if (memoryMatches.length > 0) {
    lines.push(
      memoryMatches
        .map(
          (m) =>
            `From **${m.scope === 'global' ? 'Global Memory' : 'Saved Memory'}** (${m.category}): ${m.content}`
        )
        .join('\n')
    );
  } else if (kbHits.length > 0) {
    const top = kbHits[0];
    lines.push(
      isHi
        ? `आपके नोट्स (${top.filename}) के अनुसार:\n\n${top.chunkText}`
        : `From your notes (**${top.filename}**, score ${top.score}):\n\n${top.chunkText}`
    );
  } else if (/^(?:are you able to|can you|could you|do you)\b/i.test(lower) && /\bscan\b/i.test(lower)) {
    lines.push(
      `Yes — AURA can scan your local system. Open the Visualisation view for the 3D System Graph (live running processes, software layers, impact links), or ask me to "list running software" / "system check". For live AI reasoning, configure an AI API key (Groq, NVIDIA, Anthropic, etc.) in \`.env.local\` or set LLM_PROVIDER=local.`
    );
  } else if (!hasAiProvider(settings) && !isSimpleGreetingOrStatus(message)) {
    lines.push(
      `I don't have an AI provider configured yet, so I can't web-search or reason live. I can still help locally: system check, time, memory notes, knowledge base search, list running software, and the 3D System Graph in Visualisation. Add an API key (Groq, NVIDIA, Anthropic, etc.) or set LLM_PROVIDER=local in \`.env.local\` to enable full generative reasoning.`
    );
  } else if (settings.llmProvider !== 'local' && !isSimpleGreetingOrStatus(message)) {
    // Not in Saved Memory, Global Memory, or KB -> auto-search the web (only when an AI provider is configured)
    callbacks.onToolCall('web_search', { query: message });
    const webRes = await executeTool('web_search', { query: message }, sessionId, userId, {
      executionAuthorized,
    });
    callbacks.onToolResult('web_search', webRes);
    const data = webRes.data as {
      offlineFallback?: boolean;
      results?: Array<{ title: string; snippet: string; url: string; source?: string }>;
    };
    if (data?.offlineFallback || !data?.results?.length) {
      lines.push(
        `Not found in Saved Memory, Global Memory, or Knowledge notes, and live web/AI search is unavailable offline. Configure any AI API key (GLM, OpenAI, Gemini, OpenRouter, Groq, or local Ollama) in Settings or \`.env.local\` for full generative reasoning.`
      );
    } else {
      lines.push(
        `Not found in Saved/Global Memory — here is what I found on the web:\n\n` +
        data.results
          .map((hit) => `- **${hit.title}**${hit.source ? ` (${hit.source})` : ''}: ${hit.snippet}${hit.url ? ` (${hit.url})` : ''}`)
          .join('\n')
      );
    }
  } else {
    if (isHi) {
      lines.push(
        settings.tone === 'formal'
          ? `नमस्ते। मैं AURA हूँ (${settings.mode} मोड)। बताइए, आज मैं आपकी क्या सहायता कर सकता हूँ?`
          : `नमस्ते! मैं AURA हूँ। आप समय पूछ सकते हैं, गणना कर सकते हैं, नोट्स खोज सकते हैं, या स्मार्ट-होम डिवाइस नियंत्रित कर सकते हैं।`
      );
    } else {
      const modeHint =
        settings.mode === 'security'
          ? 'Security Copilot mode active — all targets are gated by Rules of Engagement (`check_scope`).'
          : settings.mode === 'developer'
            ? 'Developer mode active — ready for architecture, code review, or tool execution.'
            : settings.mode === 'researcher'
              ? 'Researcher mode active — upload notes to Knowledge or ask me to run a background research agent.'
              : settings.mode === 'aiml'
                ? 'AI/ML Engineer mode active — ready for model search, training cost estimates, and code review.'
                : settings.mode === 'projects'
                  ? 'Project Lead mode active — ready to break goals into milestones, owners, and risks.'
                  : settings.mode === 'pentest'
                    ? 'Penetration Testing mode active — every target is ROE-gated; run a recon or scope check to begin.'
                    : settings.mode === 'monitoring'
                      ? 'Monitoring & Observability mode active — ask for a health check to gather live CPU, memory, and load metrics.'
                      : settings.mode === 'forensics'
                        ? 'Digital Forensics mode active — ready to hash, analyze entropy, extract strings, and inspect logs.'
                        : settings.mode === 'ethicalhacking'
                          ? 'Ethical Hacking mode active — defensive, ROE-gated analysis only.'
                          : 'Ready to help with saved/global memory, knowledge notes, web search, tools, or any connected AI.';
      lines.push(
        settings.tone === 'formal'
          ? `Acknowledged. ${modeHint}`
          : `Got it! ${modeHint}`
      );
    }
  }

  const { sanitized: reply } = redactSensitiveOutput(lines.join('\n\n'));
  for (const chunk of reply.split(/(\s+)/)) {
    if (chunk) {
      callbacks.onToken(chunk);
      await new Promise((r) => setTimeout(r, 8));
    }
  }
  return reply;
}
