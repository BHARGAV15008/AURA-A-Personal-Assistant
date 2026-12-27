import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { exec as execCb } from 'node:child_process';
import { promisify } from 'node:util';
import { runCalculator } from './calc';
import { getDb, getSettings } from './db';
import { buildSystemGraph } from './system-graph';
import { computeByteStats, detectMagicSignature, digitaliseArtifact, extractEntities } from './digitalisation';
import { listMemories, saveMemoryNode } from './memory-extract';
import { searchKb } from './rag';
import { createLiveTask, listLiveTasks, listNotifications } from './scheduler';
import { createActionReceipt, redactSensitiveOutput } from './policy';
import { checkScope, recordSecurityAudit, requireScope } from './security/roe';
import { executeCustomTool, getCustomTool, listEnabledCustomToolDescriptors } from './custom-tools';
import { proTools } from './pro-tools';
import { getArsenalDescriptors, isArsenalTool, runArsenalTool } from './arsenal';
import {
  brightnessControl,
  clipboardRead,
  clipboardWrite,
  desktopKeys,
  desktopType,
  focusWindow,
  getDesktopCapabilities,
  launchApp,
  listWindows,
  listWindowsByApp,
  lockScreen,
  mediaControl,
  openUrl,
  takeScreenshot,
} from './desktop';
import { analyzeImage } from './vision';
import {
  createFolder,
  deleteItem,
  listRoots,
  readFileSafe,
  scanDirectory,
  describePathSafety,
} from './filesystem';
import type { MemoryNode, ToolDescriptor, ToolResult } from './types';

const execAsync = promisify(execCb);

export const TOOL_DESCRIPTORS: ToolDescriptor[] = [
  {
    name: 'get_time',
    category: 'system.time',
    description: 'Get the current local date, time, and timezone.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { timezone: { type: 'string' } } },
  },
  {
    name: 'calculator',
    category: 'system.math',
    description: 'Evaluate arithmetic expressions safely.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] },
  },
  {
    name: 'web_search',
    category: 'web.search',
    description: 'Search the web for current information with citations.',
    tier: 1,
    costEstimate: '$0.001',
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'remember_fact',
    category: 'memory.write',
    description: 'Store a durable user preference, person, goal, routine, or fact in saved or global memory.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        content: { type: 'string' },
        category: { type: 'string', enum: ['preference', 'person', 'goal', 'fact', 'routine'] },
        scope: { type: 'string', enum: ['saved', 'global'], description: 'saved (profile) or global (shared)' },
      },
      required: ['content'],
    },
  },
  {
    name: 'recall_memory',
    category: 'memory.read',
    description: 'Search stored memory nodes in the living network.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { query: { type: 'string' } } },
  },
  {
    name: 'search_knowledge',
    category: 'kb.lookup',
    description: 'Hybrid search over the user uploaded knowledge base documents.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { query: { type: 'string' }, topK: { type: 'number' } }, required: ['query'] },
  },
  {
    name: 'smart_home_control',
    category: 'home.devices',
    description: 'Control or inspect smart-home devices (power, brightness, speed, setpointC).',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        deviceId: { type: 'string' },
        action: { type: 'string', enum: ['on', 'off', 'toggle', 'set'] },
        value: { type: 'number' },
      },
      required: ['deviceId', 'action'],
    },
  },
  {
    name: 'open_app',
    category: 'desktop.apps',
    description: 'Request opening an application on the connected desktop shell.',
    tier: 1,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { appName: { type: 'string' } }, required: ['appName'] },
  },
  {
    name: 'cve_lookup',
    category: 'security.intel',
    description: 'Look up CVE vulnerability details and remediation guidance.',
    tier: 0,
    costEstimate: '$0.001',
    parameters: { type: 'object', properties: { cveId: { type: 'string' } }, required: ['cveId'] },
  },
  {
    name: 'check_scope',
    category: 'security.roe',
    description: 'Verify whether a domain, IP, or CIDR is authorized under an active Rules-of-Engagement record.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { target: { type: 'string' } }, required: ['target'] },
  },
  {
    name: 'set_reminder',
    category: 'tasks.schedule',
    description: 'Schedule a reminder or recurring monitor in the Real-Time Task Engine.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        schedule: { type: 'string', description: 'e.g. in:10m, every:1h, or ISO timestamp' },
        kind: { type: 'string', enum: ['reminder', 'monitor', 'recon-check'] },
      },
      required: ['title', 'schedule'],
    },
  },
  {
    name: 'digitalise_document',
    category: 'vision.digitalise',
    description: 'Digitalise text, CSV, markdown, or base64 artifacts into structured entities and optional KB entries.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        filename: { type: 'string' },
        content: { type: 'string' },
        indexToKb: { type: 'boolean' },
      },
      required: ['filename', 'content'],
    },
  },
  {
    name: 'inspect_artifact',
    category: 'forensics.artifact',
    description: 'Compute SHA-256, magic signature, Shannon entropy, byte histogram, and indicators for a payload.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        input: { type: 'string' },
        encoding: { type: 'string', enum: ['utf8', 'base64', 'hex'] },
      },
      required: ['input'],
    },
  },
  {
    name: 'network_diagnostics',
    category: 'net.diagnostics',
    description: 'ROE-gated DNS and HTTP/TLS header diagnostics for an authorized domain.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string' },
      },
      required: ['target'],
    },
  },
  {
    name: 'system_telemetry',
    category: 'system.telemetry',
    description: 'Return live runtime CPU load, memory usage, uptime, and database record counts.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'fs_list_roots',
    category: 'fs.roots',
    description: 'List accessible file-system roots (home, workspace, /tmp) for safe browsing.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'fs_scan_directory',
    category: 'fs.scan',
    description: 'Scan a local directory and list files/folders recursively with depth limit (safe paths only).',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Directory path to scan (absolute or relative)' },
        depth: { type: 'number', description: 'Max recursion depth (1-5, default 2)' },
      },
      required: ['path'],
    },
  },
  {
    name: 'fs_open_file',
    category: 'fs.read',
    description: 'Read the contents of a local text file (safe paths only, max 2 MB).',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'File path to read' } },
      required: ['path'],
    },
  },
  {
    name: 'fs_create_folder',
    category: 'fs.write',
    description: 'Create a new folder (safe paths only).',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Folder path to create' } },
      required: ['path'],
    },
  },
  {
    name: 'fs_delete_item',
    category: 'fs.write',
    description: 'Delete a file or folder (T2, requires confirmation).',
    tier: 2,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File or folder path to delete' },
        confirm: { type: 'boolean', description: 'Must be true to delete' },
      },
      required: ['path', 'confirm'],
    },
  },
  {
    name: 'list_running_processes',
    category: 'system.processes',
    description: 'List currently running processes and software on the local machine (from the live system graph).',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'list_running_windows',
    category: 'desktop.windows',
    description: 'List currently open application windows on the desktop (sway/i3 via swaymsg).',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'list_running_windows_by_app',
    category: 'desktop.windows',
    description: 'List open windows grouped by application (software tabs view).',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'generate_report',
    category: 'agents.report',
    description: 'Compile stored memory nodes, KB documents, and recent security audits into an executive Markdown brief.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        topic: { type: 'string' },
      },
    },
  },
  {
    name: 'weather',
    category: 'web.weather',
    description: 'Get current weather and a multi-day forecast for a city (Open-Meteo, no API key needed).',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        city: { type: 'string', description: 'City name (defaults to AURA_HOME_CITY when set).' },
        days: { type: 'number', description: 'Forecast days (1-5, default 3).' },
      },
    },
  },
  {
    name: 'http_request',
    category: 'web.http',
    description: 'Make an HTTP request (GET/POST/PUT/PATCH/DELETE) to an API endpoint and return the response body.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string' },
        method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] },
        headers: { type: 'object' },
        body: { type: 'string' },
      },
      required: ['url'],
    },
  },
  {
    name: 'fetch_url',
    category: 'web.fetch',
    description: 'Fetch a web page and return its readable text with HTML stripped.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { url: { type: 'string' }, maxChars: { type: 'number' } },
      required: ['url'],
    },
  },
  {
    name: 'file_read',
    category: 'filesystem.read',
    description: 'Read a UTF-8 text file from the sandboxed assistant workspace (data/workspace).',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Relative path inside data/workspace' } },
      required: ['path'],
    },
  },
  {
    name: 'file_write',
    category: 'filesystem.write',
    description: 'Write or append UTF-8 text to a file inside the sandboxed assistant workspace.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        content: { type: 'string' },
        append: { type: 'boolean' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'file_list',
    category: 'filesystem.read',
    description: 'List files and directories inside the sandboxed assistant workspace.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { path: { type: 'string' } } },
  },
  {
    name: 'shell_exec',
    category: 'system.shell',
    description: 'Execute a shell command in the workspace directory. Confirm-always tier (T2).',
    tier: 2,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { command: { type: 'string' }, timeoutMs: { type: 'number' } },
      required: ['command'],
    },
  },
  {
    name: 'think',
    category: 'agent.reasoning',
    description: 'Record an explicit reasoning / scratchpad step before acting.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { thought: { type: 'string' } },
      required: ['thought'],
    },
  },
  {
    name: 'morning_brief',
    category: 'assistant.digest',
    description: 'Compile a daily brief: time, weather, reminders/tasks, notifications, memories, and knowledge base summary.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { city: { type: 'string', description: 'City for the weather section' } },
    },
  },
  {
    name: 'run_workflow',
    category: 'workflows.run',
    description: 'Run a saved multi-step workflow (custom task) by name or ID with optional input variables.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        workflow: { type: 'string', description: 'Workflow name or ID (e.g. morning-digest, deep-research)' },
        input: { type: 'object', description: 'Input variables, e.g. {"query":"..."} or {"text":"..."}' },
      },
      required: ['workflow'],
    },
  },
  {
    name: 'send_telegram',
    category: 'channels.telegram',
    description: 'Send a text message through the configured Telegram bot (TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID).',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        chatId: { type: 'string', description: 'Optional override for TELEGRAM_CHAT_ID' },
      },
      required: ['text'],
    },
  },
  {
    name: 'arxiv_search',
    category: 'research.arxiv',
    description: 'Search arXiv for AI/ML papers and return titles, authors, abstracts, dates, and links.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Research topic, e.g. "retrieval augmented generation".' },
        maxResults: { type: 'number', description: 'Number of papers (1-10, default 5).' },
      },
      required: ['query'],
    },
  },
  {
    name: 'dataset_search',
    category: 'research.datasets',
    description: 'Search Hugging Face datasets for AI/ML training and evaluation data.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        maxResults: { type: 'number', description: '1-10 (default 6).' },
      },
      required: ['query'],
    },
  },
  {
    name: 'repo_scan',
    category: 'developer.repo',
    description: 'Scan the sandboxed workspace: languages, manifests, file counts, largest files, and TODO/FIXME markers.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { path: { type: 'string' } } },
  },
  {
    name: 'code_review',
    category: 'developer.review',
    description: 'Static security and quality review of a code snippet or workspace file (injection, secrets, weak crypto, XSS, risky APIs).',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Code to review (or use path).' },
        path: { type: 'string', description: 'Workspace file to review.' },
        language: { type: 'string' },
      },
    },
  },
  {
    name: 'secret_scan',
    category: 'security.secrets',
    description: 'Scan workspace files for leaked API keys, private keys, JWTs, and other hardcoded credentials (matches are masked).',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { path: { type: 'string' } } },
  },
  {
    name: 'run_tests',
    category: 'developer.tests',
    description: 'Run an allowlisted test command (npm/pnpm/yarn/npx/vitest/pytest/go/cargo/dotnet) in the project root. Tier-2 confirm.',
    tier: 2,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { command: { type: 'string', description: 'Test command, default "npm test".' } },
    },
  },
  {
    name: 'security_headers',
    category: 'security.web',
    description: 'Fetch a URL and grade security headers (CSP, HSTS, XFO, XCTO, referrer, permissions, COOP/CORP). ROE-gated.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { url: { type: 'string' } },
      required: ['url'],
    },
  },
  {
    name: 'tls_inspect',
    category: 'security.tls',
    description: 'Inspect a TLS certificate and handshake (issuer, expiry, SANs, protocol, cipher, fingerprint). ROE-gated.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { target: { type: 'string' }, port: { type: 'number' } },
      required: ['target'],
    },
  },
  {
    name: 'dns_recon',
    category: 'security.dns',
    description: 'Passive DNS reconnaissance: A, AAAA, MX, TXT, NS, and CNAME records. ROE-gated.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { target: { type: 'string' }, recordTypes: { type: 'string', description: 'Comma list, default all.' } },
      required: ['target'],
    },
  },
  {
    name: 'ip_intel',
    category: 'security.osint',
    description: 'RDAP registration intelligence for an IP or domain (network owner, status, events). ROE-gated.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { target: { type: 'string' } },
      required: ['target'],
    },
  },
  {
    name: 'port_scan',
    category: 'security.pentest',
    description: 'Authorized TCP connect scan of common ports or a supplied list/range (max 200 ports). ROE-gated, Tier-2.',
    tier: 2,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        ports: { type: 'string', description: 'e.g. "22,80,443" or "1-1024" (max 200 ports).' },
      },
      required: ['target'],
    },
  },
  {
    name: 'network_monitor',
    category: 'security.monitor',
    description: 'Monitor an authorized host: DNS resolution, TCP latency samples, jitter, and loss for a port. ROE-gated.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        port: { type: 'number', description: 'Default 443.' },
        samples: { type: 'number', description: '2-10 (default 4).' },
      },
      required: ['target'],
    },
  },
  {
    name: 'ioc_extract',
    category: 'security.forensics',
    description: 'Extract indicators of compromise (IPs, domains, URLs, hashes, emails, CVEs) from text or logs.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string' } },
      required: ['text'],
    },
  },
  {
    name: 'log_analyze',
    category: 'security.forensics',
    description: 'Analyze authentication/web logs for failed logins, error spikes, top source IPs, and suspicious lines.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string' }, maxLines: { type: 'number' } },
      required: ['text'],
    },
  },
  {
    name: 'threat_model',
    category: 'security.architecture',
    description: 'Generate a STRIDE + AI/LLM threat model with controls and test ideas from a system description.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { description: { type: 'string' }, systemType: { type: 'string' } },
      required: ['description'],
    },
  },
  {
    name: 'pentest_plan',
    category: 'security.pentest',
    description: 'Build an authorized PTES/OWASP test plan for web, API, network, cloud, mobile, or LLM systems.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        targetType: { type: 'string', enum: ['web', 'api', 'network', 'cloud', 'mobile', 'llm'] },
        target: { type: 'string' },
        depth: { type: 'string', enum: ['quick', 'standard', 'deep'] },
      },
      required: ['targetType'],
    },
  },
  {
    name: 'password_audit',
    category: 'security.identity',
    description: 'Offline password strength audit: entropy, patterns, reuse risk, and estimated crack time (never stored or transmitted).',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: { password: { type: 'string' } },
      required: ['password'],
    },
  },
  {
    name: 'media_control',
    category: 'desktop.media',
    description: 'Control system audio and media playback: status, volume up/down, set volume %, mute toggle, play/pause, next/previous/stop.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'volume_up', 'volume_down', 'set_volume', 'mute', 'unmute', 'play_pause', 'next', 'previous', 'stop'],
        },
        level: { type: 'number', description: 'Volume percent (0-100) for set_volume.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'brightness_control',
    category: 'desktop.display',
    description: 'Read or change screen brightness: status, set %, up, down (via brightnessctl).',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['status', 'set', 'up', 'down'] },
        level: { type: 'number', description: 'Brightness percent (1-100) for set.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'clipboard',
    category: 'desktop.clipboard',
    description: 'Read from or write to the desktop clipboard (Wayland wl-paste / wl-copy). Secrets in read output are redacted.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['read', 'write'] },
        text: { type: 'string', description: 'Text to copy for write.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'screen_look',
    category: 'desktop.vision',
    description:
      'Capture the current desktop screen and answer a question about it using local/cloud vision models (what is on screen, read errors, describe the active window).',
    tier: 1,
    costEstimate: '$0.001',
    parameters: {
      type: 'object',
      properties: { question: { type: 'string', description: 'What to look for or read on the screen.' } },
      required: ['question'],
    },
  },
  {
    name: 'desktop_action',
    category: 'desktop.pilot',
    description:
      'Pilot mode desktop control (Tier-2 confirm): type text, press key shortcuts, open an app or URL, list/focus windows, lock the session, or report desktop bridge capabilities.',
    tier: 2,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['type', 'keys', 'open_url', 'open_app', 'list_windows', 'focus_window', 'lock', 'status'],
        },
        text: { type: 'string', description: 'Text to type (type).' },
        keys: { type: 'string', description: 'Key shortcut like ctrl+s, alt+tab, enter (keys).' },
        url: { type: 'string', description: 'http(s) URL to open (open_url).' },
        app: { type: 'string', description: 'Desktop app name (open_app).' },
        query: { type: 'string', description: 'Window title/app id fragment (focus_window).' },
      },
      required: ['action'],
    },
  },
  {
    name: 'os_app_launcher',
    category: 'desktop.apps',
    description:
      'Direct OS application launcher: open specific apps (file manager, terminal, downloads, browser, media player), close apps, adjust volume, or take screenshots on the local desktop.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['open', 'close', 'volume_up', 'volume_down', 'mute', 'unmute', 'screenshot', 'open_folder'],
          description: 'Action to perform.',
        },
        app: { type: 'string', description: 'App name or command (e.g. thunar, terminal, firefox, vlc, code).' },
        folder: { type: 'string', description: 'Folder path to open (e.g. Downloads, Documents, /tmp).' },
      },
      required: ['action'],
    },
  },
  /*=============================================================================
    SYSTEM / PROCESS / NETWORK CONTROL
  ============================================================================*/
  {
    name: 'ps_list',
    category: 'system.processes',
    description: 'List all running processes with PID, PPID, user, state, CPU, memory, RSS, and command.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'ps_kill',
    category: 'system.processes',
    description: 'Send a signal to a process by PID (default TERM). Tier-2 confirm for destructive signals.',
    tier: 2,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        pid: { type: 'number', description: 'Process ID to signal' },
        signal: { type: 'string', description: 'Signal name (TERM, HUP, INT, KILL, STOP, CONT), default TERM' },
      },
      required: ['pid'],
    },
  },
  {
    name: 'ps_pause',
    category: 'system.processes',
    description: 'Pause (SIGSTOP) a running process by PID. Tier-2 confirm.',
    tier: 2,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { pid: { type: 'number' } }, required: ['pid'] },
  },
  {
    name: 'ps_resume',
    category: 'system.processes',
    description: 'Resume (SIGCONT) a paused process by PID.',
    tier: 1,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { pid: { type: 'number' } }, required: ['pid'] },
  },
  {
    name: 'net_ifconfig',
    category: 'net.interfaces',
    description: 'List network interfaces, IP addresses, MAC addresses, and link state via `ip addr show`.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'net_routes',
    category: 'net.routing',
    description: 'Show the IP routing table via `ip route show`.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'net_connections',
    category: 'net.connections',
    description: 'List active TCP/UDP connections and listening ports via `ss -tulnp`.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'net_ping',
    category: 'net.diagnostics',
    description: 'Ping a host (4 ICMP packets) and return round-trip times. ROE-gated for external targets.',
    tier: 1,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { target: { type: 'string' } }, required: ['target'] },
  },
  {
    name: 'net_traceroute',
    category: 'net.diagnostics',
    description: 'Trace route to a host (max 15 hops). ROE-gated for external targets.',
    tier: 1,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { target: { type: 'string' } }, required: ['target'] },
  },
  {
    name: 'net_port_check',
    category: 'net.portscan',
    description: 'TCP connect check to a specific host:port. ROE-gated for external targets.',
    tier: 2,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string' },
        port: { type: 'number', description: 'TCP port number (1-65535)' },
      },
      required: ['target', 'port'],
    },
  },
  {
    name: 'sys_info',
    category: 'system.info',
    description: 'Return live system information: hostname, platform, CPU count, memory, load average, uptime, user, network interfaces.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'sys_services',
    category: 'system.services',
    description: 'List running systemd services with unit, load, active, and sub states.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'sys_disk',
    category: 'system.storage',
    description: 'Show disk usage by filesystem via `df -h` (size, used, available, use%, mountpoint).',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'sys_mounts',
    category: 'system.storage',
    description: 'List mounted filesystems via `mount`.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'sys_dmesg',
    category: 'system.logs',
    description: 'Show recent kernel ring buffer messages via `dmesg -T`. Configurable line count.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { lines: { type: 'number', description: 'Number of recent lines (default 50)' } } },
  },
  /*=============================================================================
    RESEARCHER / AI-ML / PROJECTS / CODING
  ============================================================================*/
  {
    name: 'huggingface_search',
    category: 'research.datasets',
    description: 'Search Hugging Face models by query with download/like counts, tags, and pipeline type.',
    tier: 1,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        limit: { type: 'number', description: 'Number of results (1-20, default 5)' },
      },
      required: ['query'],
    },
  },
  {
    name: 'training_calculator',
    category: 'aiml.training',
    description: 'Estimate AI/ML training cost, time, and FLOPs from model size, dataset size, GPU count, and GPU type.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        params: { type: 'object', description: 'Calculator parameters (modelSizeB, datasetSizeB, gpus, gpuType)' },
      },
      required: ['params'],
    },
  },
  {
    name: 'code_review_advanced',
    category: 'developer.review',
    description: 'Deep static security and quality review of code: injection, XSS, weak crypto, hardcoded secrets, XSS, SQLi, risky APIs, with line numbers and severity.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Code to review' },
        language: { type: 'string', description: 'Programming language hint' },
      },
      required: ['code'],
    },
  },
  /*=============================================================================
    CYBERSECURITY / PENETRATION TESTING / FORENSICS / ETHICAL HACKING
  ============================================================================*/
  {
    name: 'whois_lookup',
    category: 'security.osint',
    description: 'WHOIS/RDAP registration intelligence for a domain or IP (registrar, dates, name servers, contacts). ROE-gated.',
    tier: 1,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { target: { type: 'string' } }, required: ['target'] },
  },
  {
    name: 'file_hash',
    category: 'forensics.hash',
    description: 'Compute cryptographic hash (md5/sha1/sha256/sha512) of a local file. Read-only, safe paths only.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path' },
        algo: { type: 'string', enum: ['md5', 'sha1', 'sha256', 'sha512'], description: 'Hash algorithm (default sha256)' },
      },
      required: ['path'],
    },
  },
  {
    name: 'file_entropy',
    category: 'forensics.entropy',
    description: 'Compute Shannon entropy of a local file (0-8 bits/byte) to detect encryption, packing, or obfuscation.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
  },
  {
    name: 'strings_extract',
    category: 'forensics.strings',
    description: 'Extract printable ASCII strings from a binary file with configurable minimum length.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        minLength: { type: 'number', description: 'Minimum string length (default 4)' },
      },
      required: ['path'],
    },
  },
  {
    name: 'log_analyze_advanced',
    category: 'forensics.logs',
    description: 'Analyze log files for error/warning/critical counts, top source IPs, and pattern matches.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        pattern: { type: 'string', description: 'Regex pattern to filter lines' },
        lines: { type: 'number', description: 'Number of recent lines to return (default 100)' },
      },
      required: ['path'],
    },
  },
  {
    name: 'password_strength',
    category: 'security.identity',
    description: 'Offline password strength audit: length, character classes, entropy, patterns, estimated crack time (never stored).',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { password: { type: 'string' } }, required: ['password'] },
  },
  {
    name: 'hash_identify',
    category: 'forensics.hash',
    description: 'Identify likely hash algorithm from length and character set (MD5, SHA-1, SHA-256, SHA-512, bcrypt, etc.).',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { hash: { type: 'string' } }, required: ['hash'] },
  },
  /*=============================================================================
    MONITORING / OBSERVABILITY
  ============================================================================*/
  {
    name: 'sys_cpu',
    category: 'system.monitor',
    description: 'Return live CPU usage percentage, per-core breakdown, and load average.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'sys_mem',
    category: 'system.monitor',
    description: 'Return live memory usage: total, free, used bytes, and usage percentage.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'sys_load',
    category: 'system.monitor',
    description: 'Return 1/5/15 minute load averages and per-core load percentage.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'sys_uptime',
    category: 'system.monitor',
    description: 'Return system uptime in seconds and days.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'net_bandwidth',
    category: 'net.monitor',
    description: 'Measure network interface bytes/bits per second by sampling /proc/net/dev over 1 second.',
    tier: 0,
    costEstimate: '$0',
    parameters: { type: 'object', properties: { interface: { type: 'string', description: 'Interface name (default eth0)' } } },
  },
  {
    name: 'eval_list_suites',
    category: 'ai.evaluation',
    description: 'List saved Model Lab eval suites and recent evaluation runs with pass rate, latency, tokens and estimated cost.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        includeRuns: { type: 'boolean', description: 'Include the latest runs (default true).' },
      },
    },
  },
  {
    name: 'eval_run_suite',
    category: 'ai.evaluation',
    description:
      'Run a Model Lab eval suite against one or more configured LLM providers/models and record pass rate, latency, tokens and estimated cost under a USD budget cap. Requires a verified voice/face session.',
    tier: 1,
    costEstimate: '$0.001+',
    parameters: {
      type: 'object',
      properties: {
        suiteId: { type: 'string' },
        suiteName: { type: 'string' },
        targets: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              provider: { type: 'string' },
              model: { type: 'string' },
              maxTokens: { type: 'number' },
              temperature: { type: 'number' },
            },
            required: ['provider'],
          },
        },
        budgetUsd: { type: 'number' },
      },
    },
  },
  {
    name: 'eval_compare_runs',
    category: 'ai.evaluation',
    description:
      'Compare two Model Lab eval runs: pass-rate, latency, token and cost deltas plus per-case improvements or regressions.',
    tier: 0,
    costEstimate: '$0',
    parameters: {
      type: 'object',
      properties: {
        baselineRunId: { type: 'string' },
        candidateRunId: { type: 'string' },
      },
      required: ['baselineRunId', 'candidateRunId'],
    },
  },
];

export function getToolDescriptors(userId = 'default'): ToolDescriptor[] {
  return [...TOOL_DESCRIPTORS, ...listEnabledCustomToolDescriptors(userId)];
}

/**
 * Full registry for listings/stats: 91 core tools + 161 Python-backed
 * Cyber/AI-ML arsenal tools + enabled custom tools. Chat tool-calling keeps
 * using `getToolDescriptors()` so the LLM payload stays compact.
 */
export function getAllToolDescriptors(userId = 'default'): ToolDescriptor[] {
  return [...TOOL_DESCRIPTORS, ...getArsenalDescriptors(), ...listEnabledCustomToolDescriptors(userId)];
}

const WEATHER_CODES: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  56: 'Light freezing drizzle',
  57: 'Dense freezing drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Heavy freezing rain',
  71: 'Slight snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  85: 'Slight snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with slight hail',
  99: 'Thunderstorm with heavy hail',
};

function weatherCodeLabel(code: number | undefined | null): string {
  if (code === undefined || code === null) return 'Unknown';
  return WEATHER_CODES[code] || `Code ${code}`;
}

function defaultCity(): string {
  // No hardcoded home city: set AURA_HOME_CITY (or pass a city) to use weather defaults.
  return (process.env.AURA_HOME_CITY || process.env.HOME_CITY || '').trim();
}

function displayLocale(): string {
  return (process.env.AURA_LOCALE || 'en-IN').trim() || 'en-IN';
}

function defaultTimezone(): string {
  const configured = (process.env.AURA_TIMEZONE || '').trim();
  if (configured) return configured;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

async function fetchWeather(city: string, days: number): Promise<ToolResult> {
  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!geoRes.ok) return { ok: false, error: `Geocoding failed (HTTP ${geoRes.status}).` };
    const geo = (await geoRes.json()) as {
      results?: Array<{ name: string; country?: string; admin1?: string; latitude: number; longitude: number }>;
    };
    const loc = geo.results?.[0];
    if (!loc) return { ok: false, error: `City "${city}" not found.` };

    const fRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}` +
        `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m` +
        `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=${days}&timezone=auto`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (!fRes.ok) return { ok: false, error: `Forecast failed (HTTP ${fRes.status}).` };
    const fc = (await fRes.json()) as {
      current?: Record<string, number>;
      current_units?: Record<string, string>;
      daily?: {
        time?: string[];
        weather_code?: number[];
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_probability_max?: number[];
      };
    };
    const cur = fc.current ?? {};
    const daily = fc.daily ?? {};
    const forecast = (daily.time ?? []).map((date, i) => ({
      date,
      condition: weatherCodeLabel(daily.weather_code?.[i]),
      maxC: daily.temperature_2m_max?.[i],
      minC: daily.temperature_2m_min?.[i],
      rainChancePct: daily.precipitation_probability_max?.[i] ?? null,
    }));
    return {
      ok: true,
      badge: 'REAL',
      data: {
        location: {
          name: loc.name,
          region: loc.admin1 ?? '',
          country: loc.country ?? '',
          latitude: loc.latitude,
          longitude: loc.longitude,
        },
        current: {
          temperatureC: cur.temperature_2m,
          feelsLikeC: cur.apparent_temperature,
          humidityPct: cur.relative_humidity_2m,
          windKph: cur.wind_speed_10m,
          precipitationMm: cur.precipitation,
          condition: weatherCodeLabel(cur.weather_code),
          unit: fc.current_units?.temperature_2m ?? '°C',
        },
        forecast,
        source: 'Open-Meteo',
      },
    };
  } catch (err) {
    return { ok: false, error: `Weather lookup failed: ${err instanceof Error ? err.message : 'network error'}` };
  }
}

function workspaceRoot(): string {
  const root = path.join(process.cwd(), 'data', 'workspace');
  fs.mkdirSync(root, { recursive: true });
  return path.resolve(root);
}

function resolveWorkspacePath(relPath: string): string {
  const root = workspaceRoot();
  const target = path.resolve(root, relPath || '.');
  if (target !== root && !target.startsWith(root + path.sep)) {
    throw new Error('Path escapes the sandboxed workspace.');
  }
  return target;
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

// ── Advanced developer / research / cybersecurity helpers ──────────────────

function cleanTarget(input: unknown): string {
  return String(input ?? '')
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .split('/')[0]
    .split('?')[0]
    .split('#')[0]
    .replace(/:\d+$/, '')
    .replace(/\.$/, '')
    .toLowerCase();
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');
}

async function arxivSearch(query: string, maxResults = 5): Promise<ToolResult> {
  const n = Math.max(1, Math.min(10, Math.round(maxResults || 5)));
  const q = query.trim();
  if (!q) return { ok: false, error: 'A research query is required.' };
  try {
    const url =
      `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(q)}` +
      `&start=0&max_results=${n}&sortBy=relevance&sortOrder=descending`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      headers: { 'User-Agent': 'AURA-Research/2.0 (+local)' },
    });
    if (!res.ok) return { ok: false, error: `arXiv returned HTTP ${res.status}.` };
    const xml = await res.text();
    const blocks = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, n);
    const pick = (block: string, tag: string): string => {
      const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
      return m ? decodeXmlEntities(m[1].replace(/\s+/g, ' ').trim()) : '';
    };
    const papers = blocks.map((m) => {
      const block = m[1];
      const pdfMatch =
        block.match(/<link[^>]*title="pdf"[^>]*href="([^"]+)"/) ||
        block.match(/<link[^>]*href="([^"]+)"[^>]*title="pdf"/);
      const authors = [...block.matchAll(/<name>([\s\S]*?)<\/name>/g)]
        .map((a) => decodeXmlEntities(a[1].trim()))
        .slice(0, 8);
      return {
        id: pick(block, 'id'),
        title: pick(block, 'title'),
        summary: pick(block, 'summary'),
        published: pick(block, 'published'),
        updated: pick(block, 'updated'),
        authors,
        pdf: pdfMatch?.[1] ?? '',
      };
    });
    return {
      ok: true,
      badge: 'REAL',
      data: { query: q, count: papers.length, papers, source: 'arXiv' },
    };
  } catch (err) {
    return { ok: false, error: `arXiv search failed: ${err instanceof Error ? err.message : 'network error'}` };
  }
}

async function datasetSearch(query: string, maxResults = 6): Promise<ToolResult> {
  const n = Math.max(1, Math.min(10, Math.round(maxResults || 6)));
  const q = query.trim();
  if (!q) return { ok: false, error: 'A dataset query is required.' };
  try {
    const res = await fetch(
      `https://huggingface.co/api/datasets?search=${encodeURIComponent(q)}&limit=${n}&sort=downloads&direction=-1`,
      { signal: AbortSignal.timeout(12000), headers: { 'User-Agent': 'AURA-Research/2.0 (+local)' } }
    );
    if (!res.ok) return { ok: false, error: `Hugging Face returned HTTP ${res.status}.` };
    const json = (await res.json()) as Array<{
      id?: string;
      downloads?: number;
      likes?: number;
      tags?: string[];
      lastModified?: string;
    }>;
    const datasets = (Array.isArray(json) ? json : []).slice(0, n).map((d) => ({
      id: d.id ?? '',
      downloads: d.downloads ?? 0,
      likes: d.likes ?? 0,
      tags: (d.tags ?? []).slice(0, 8),
      lastModified: d.lastModified ?? '',
      url: d.id ? `https://huggingface.co/datasets/${d.id}` : '',
    }));
    return { ok: true, badge: 'REAL', data: { query: q, count: datasets.length, datasets, source: 'Hugging Face' } };
  } catch (err) {
    return { ok: false, error: `Dataset search failed: ${err instanceof Error ? err.message : 'network error'}` };
  }
}

function listWorkspaceFiles(rel = '.', maxFiles = 500): Array<{ relPath: string; absPath: string; size: number }> {
  const root = workspaceRoot();
  const start = resolveWorkspacePath(rel || '.');
  const out: Array<{ relPath: string; absPath: string; size: number }> = [];
  const stack: string[] = [start];
  while (stack.length > 0 && out.length < maxFiles) {
    const dir = stack.pop() as string;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (out.length >= maxFiles) break;
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.next') continue;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(abs);
      } else if (entry.isFile()) {
        try {
          out.push({ relPath: path.relative(root, abs), absPath: abs, size: fs.statSync(abs).size });
        } catch {
          // skip unreadable files
        }
      }
    }
  }
  return out;
}

const LANGUAGE_BY_EXT: Record<string, string> = {
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.py': 'Python',
  '.go': 'Go',
  '.rs': 'Rust',
  '.java': 'Java',
  '.kt': 'Kotlin',
  '.rb': 'Ruby',
  '.php': 'PHP',
  '.cs': 'C#',
  '.c': 'C',
  '.h': 'C/C++',
  '.cpp': 'C++',
  '.hpp': 'C++',
  '.swift': 'Swift',
  '.sh': 'Shell',
  '.sql': 'SQL',
  '.md': 'Markdown',
  '.json': 'JSON',
  '.yml': 'YAML',
  '.yaml': 'YAML',
};

function repoScan(rel = '.'): ToolResult {
  try {
    const files = listWorkspaceFiles(rel, 500);
    const languageCounts: Record<string, number> = {};
    for (const f of files) {
      const lang = LANGUAGE_BY_EXT[path.extname(f.relPath).toLowerCase()];
      if (lang) languageCounts[lang] = (languageCounts[lang] ?? 0) + 1;
    }
    const manifestNames = new Set([
      'package.json',
      'package-lock.json',
      'pnpm-lock.yaml',
      'yarn.lock',
      'requirements.txt',
      'pyproject.toml',
      'go.mod',
      'Cargo.toml',
      'pom.xml',
      'build.gradle',
      'Dockerfile',
      'docker-compose.yml',
      'README.md',
      'tsconfig.json',
    ]);
    const manifests = files
      .filter((f) => manifestNames.has(path.basename(f.relPath)))
      .map((f) => f.relPath)
      .slice(0, 20);
    const textFiles = files
      .filter((f) => f.size < 200_000 && /\.(ts|tsx|js|jsx|py|go|rs|java|kt|rb|php|cs|c|cpp|h|hpp|md|json|ya?ml|toml|sh|sql|txt)$/i.test(f.relPath))
      .slice(0, 150);
    const todos: Array<{ file: string; line: number; text: string }> = [];
    for (const f of textFiles) {
      let content = '';
      try {
        content = fs.readFileSync(f.absPath, 'utf8');
      } catch {
        continue;
      }
      content.split(/\r?\n/).forEach((line, idx) => {
        if (todos.length < 40 && /\b(TODO|FIXME|HACK|XXX)\b/.test(line)) {
          todos.push({ file: f.relPath, line: idx + 1, text: line.trim().slice(0, 180) });
        }
      });
    }
    const largest = [...files].sort((a, b) => b.size - a.size).slice(0, 8).map((f) => ({
      path: f.relPath,
      sizeBytes: f.size,
    }));
    return {
      ok: true,
      badge: 'REAL',
      data: {
        root: rel || '.',
        fileCount: files.length,
        truncated: files.length >= 500,
        languageCounts,
        manifests,
        todos,
        largest,
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Repository scan failed.' };
  }
}

const CODE_REVIEW_RULES: Array<{ id: string; severity: 'high' | 'medium' | 'low' | 'info'; message: string; pattern: RegExp }> = [
  {
    id: 'dynamic-code',
    severity: 'high',
    message: 'Dynamic code execution can become remote code execution. Remove eval/new Function or strictly allowlist input.',
    pattern: /\beval\s*\(|new\s+Function\s*\(/,
  },
  {
    id: 'shell-exec',
    severity: 'high',
    message: 'Shell execution with interpolated values risks command injection. Use execFile/spawn with an argument array.',
    pattern: /(?:exec|execSync|spawn|spawnSync)\s*\(/,
  },
  {
    id: 'sql-injection',
    severity: 'high',
    message: 'SQL built with concatenation or interpolation risks injection. Use parameterized queries.',
    pattern: /(?:SELECT|INSERT|UPDATE|DELETE)[^;\n]{0,140}(?:\+|\$\{|%s|\.format\s*\()/i,
  },
  {
    id: 'xss',
    severity: 'high',
    message: 'Direct HTML injection risks XSS. Sanitize untrusted HTML or render text instead.',
    pattern: /dangerouslySetInnerHTML|\.innerHTML\s*=|document\.write\s*\(/,
  },
  {
    id: 'weak-crypto',
    severity: 'medium',
    message: 'MD5/SHA-1 are unsuitable for passwords or integrity decisions. Use SHA-256+ or Argon2/bcrypt for passwords.',
    pattern: /\b(?:md5|sha1)\s*\(|createHash\s*\(\s*['"](?:md5|sha1)['"]/i,
  },
  {
    id: 'hardcoded-secret',
    severity: 'high',
    message: 'Hardcoded credential detected. Move it to environment variables or a secret manager.',
    pattern: /(?:api[_-]?key|secret|password|token)\s*[:=]\s*['"][^'"\s]{8,}['"]/i,
  },
  {
    id: 'tls-verify-disabled',
    severity: 'high',
    message: 'TLS verification is disabled, enabling man-in-the-middle attacks.',
    pattern: /rejectUnauthorized\s*:\s*false|verify\s*=\s*False|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0/,
  },
  {
    id: 'insecure-transport',
    severity: 'low',
    message: 'Plain HTTP endpoint; prefer HTTPS and HSTS.',
    pattern: /['"]http:\/\/(?!localhost|127\.0\.0\.1|0\.0\.0\.0)/,
  },
  {
    id: 'weak-random',
    severity: 'medium',
    message: 'Math.random is not cryptographically secure. Use crypto.randomBytes/randomUUID for security values.',
    pattern: /Math\.random\s*\(/,
  },
  {
    id: 'unfinished-security',
    severity: 'info',
    message: 'Security-relevant TODO/FIXME left in code.',
    pattern: /\b(?:TODO|FIXME|HACK)\b/,
  },
];

function maskEvidence(line: string): string {
  return line
    .replace(/([:=]\s*['"])([^'"]{4,})(['"])/g, (_m, a: string, b: string, c: string) => `${a}${b.slice(0, 2)}***${c}`)
    .slice(0, 180);
}

function codeReview(input: { code?: string; path?: string; language?: string }): ToolResult {
  try {
    let code = String(input.code ?? '');
    let source = input.language ? `snippet (${input.language})` : 'snippet';
    if (!code.trim() && input.path) {
      const target = resolveWorkspacePath(String(input.path));
      if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
        return { ok: false, error: `File not found in workspace: ${input.path}` };
      }
      code = fs.readFileSync(target, 'utf8');
      source = path.relative(workspaceRoot(), target);
    }
    if (!code.trim()) return { ok: false, error: 'Provide code or a workspace path to review.' };
    if (code.length > 200_000) return { ok: false, error: 'Code is too large (max 200k chars).' };

    const findings: Array<{ rule: string; severity: string; line: number; message: string; evidence: string }> = [];
    code.split(/\r?\n/).forEach((line, idx) => {
      for (const rule of CODE_REVIEW_RULES) {
        if (rule.pattern.test(line)) {
          findings.push({
            rule: rule.id,
            severity: rule.severity,
            line: idx + 1,
            message: rule.message,
            evidence: rule.id === 'hardcoded-secret' ? maskEvidence(line.trim()) : line.trim().slice(0, 180),
          });
        }
      }
    });
    const counts = { high: 0, medium: 0, low: 0, info: 0 } as Record<string, number>;
    for (const f of findings) counts[f.severity] = (counts[f.severity] ?? 0) + 1;
    const summary =
      findings.length === 0
        ? `No issues found by the static rules in ${source}.`
        : `${findings.length} finding(s) in ${source}: ${counts.high} high, ${counts.medium} medium, ${counts.low} low, ${counts.info} info.`;
    const markdown = [
      `### Code review — ${source}`,
      '',
      summary,
      '',
      ...(findings.length
        ? findings
            .slice(0, 30)
            .map((f) => `- **${f.severity.toUpperCase()}** L${f.line} (${f.rule}): ${f.message}\n  \`${f.evidence}\``)
        : ['- Static checks passed; still review logic, authorization, and tests manually.']),
    ].join('\n');
    return {
      ok: true,
      badge: 'REAL',
      data: { source, linesReviewed: code.split(/\r?\n/).length, counts, findings: findings.slice(0, 50), summary, markdown },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Code review failed.' };
  }
}

const SECRET_RULES: Array<{ id: string; label: string; pattern: RegExp }> = [
  { id: 'aws-access-key', label: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/g },
  { id: 'github-token', label: 'GitHub token', pattern: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g },
  { id: 'slack-token', label: 'Slack token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { id: 'private-key', label: 'Private key block', pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
  { id: 'jwt', label: 'JSON Web Token', pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  {
    id: 'generic-secret',
    label: 'Hardcoded secret assignment',
    pattern: /(?:api[_-]?key|secret|token|password)\s*[:=]\s*['"]([A-Za-z0-9_\-./+=]{16,})['"]/gi,
  },
];

function secretScan(rel = '.'): ToolResult {
  try {
    const files = listWorkspaceFiles(rel, 300).filter(
      (f) =>
        f.size < 512_000 &&
        !/\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|tar|onnx|bin|wav|mp3|mp4|woff2?|ttf|lock)$/i.test(f.relPath)
    );
    const findings: Array<{ file: string; line: number; type: string; label: string; match: string }> = [];
    for (const f of files) {
      let content = '';
      try {
        content = fs.readFileSync(f.absPath, 'utf8');
      } catch {
        continue;
      }
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (findings.length >= 60) return;
        if (/your[_-]|example|placeholder|changeme|xxxx|process\.env|os\.environ|<redacted>/i.test(line)) return;
        for (const rule of SECRET_RULES) {
          rule.pattern.lastIndex = 0;
          const match = rule.pattern.exec(line);
          if (!match) continue;
          const raw = rule.id === 'generic-secret' ? match[1] ?? match[0] : match[0];
          const masked = raw.length <= 8 ? '***' : `${raw.slice(0, 4)}…${raw.slice(-2)}`;
          findings.push({ file: f.relPath, line: idx + 1, type: rule.id, label: rule.label, match: masked });
        }
      });
    }
    const markdown = [
      '### Secret scan',
      '',
      `Scanned ${files.length} workspace file(s); found ${findings.length} potential secret(s).`,
      '',
      ...(findings.length
        ? findings.slice(0, 30).map((f) => `- **${f.label}** in \`${f.file}:${f.line}\` — \`${f.match}\``)
        : ['- No exposed credentials detected by the rule set.']),
      '',
      'Rotate any real credential found, remove it from git history, and move it to a secret manager.',
    ].join('\n');
    return {
      ok: true,
      badge: 'REAL',
      data: { scannedFiles: files.length, findingCount: findings.length, findings, markdown },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Secret scan failed.' };
  }
}

async function runTests(commandInput: string): Promise<ToolResult> {
  const command = (commandInput || 'npm test').trim();
  if (!/^(npm|pnpm|yarn|npx|vitest|pytest|python\s+-m\s+pytest|go\s+test|cargo\s+test|dotnet\s+test)\b/i.test(command)) {
    return { ok: false, error: 'Only allowlisted test commands are supported (npm, pnpm, yarn, npx, vitest, pytest, go test, cargo test, dotnet test).' };
  }
  if (/[;&|`$><\r\n]/.test(command)) {
    return { ok: false, error: 'Shell metacharacters and newlines are not allowed in test commands.' };
  }
  const timeoutMs = 120_000;
  const shell = process.platform === 'win32' ? process.env.ComSpec || 'cmd.exe' : '/bin/bash';
  try {
    const { stdout, stderr } = await execAsync(command, {
      cwd: process.cwd(),
      timeout: timeoutMs,
      maxBuffer: 2 * 1024 * 1024,
      shell,
    });
    return {
      ok: true,
      badge: 'REAL',
      data: {
        command,
        exitCode: 0,
        passed: true,
        stdout: stdout.slice(0, 20_000),
        stderr: stderr.slice(0, 4_000),
        markdown: `### Tests passed\n\n\`${command}\` exited 0.\n\n\`\`\`\n${stdout.slice(-6_000)}\n\`\`\``,
      },
    };
  } catch (err) {
    const e = err as { code?: number | string; stdout?: string; stderr?: string; message?: string; killed?: boolean };
    return {
      ok: false,
      error: e.killed ? `Tests timed out after ${timeoutMs}ms.` : `Tests failed (exit ${e.code ?? 'unknown'}).`,
      badge: 'REAL',
      data: {
        command,
        exitCode: typeof e.code === 'number' ? e.code : 1,
        passed: false,
        stdout: (e.stdout ?? '').slice(0, 20_000),
        stderr: (e.stderr ?? e.message ?? '').slice(0, 6_000),
        markdown: `### Tests failed\n\n\`${command}\` exited ${e.code ?? 'unknown'}.\n\n\`\`\`\n${(e.stdout ?? '') + (e.stderr ?? '')}\n\`\`\``.slice(0, 12_000),
      },
    };
  }
}

function requireToolScope(target: string, toolName: string): { ok: true; scopeRef: string } | { ok: false; error: string } {
  try {
    const scope = requireScope(target, `tool:${toolName}`);
    return { ok: true, scopeRef: scope.authorizationRef };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Refused by ROE gate.' };
  }
}

async function securityHeaders(urlInput: string): Promise<ToolResult> {
  const url = /^https?:\/\//i.test(urlInput.trim()) ? urlInput.trim() : `https://${urlInput.trim()}`;
  const target = cleanTarget(url);
  if (!target) return { ok: false, error: 'A URL or host is required.' };
  const gate = requireToolScope(target, 'security_headers');
  if (!gate.ok) return { ok: false, error: gate.error };
  try {
    let currentUrl = url;
    let res: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      res = await fetch(currentUrl, {
        redirect: 'manual',
        signal: AbortSignal.timeout(12000),
        headers: { 'User-Agent': 'AURA-Security/2.0 (+authorized assessment)' },
      });
      const location = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && location) {
        const nextUrl = new URL(location, currentUrl).toString();
        if (!/^https?:\/\//i.test(nextUrl)) {
          return { ok: false, error: 'Redirect to a non-HTTP(S) scheme was blocked.' };
        }
        const nextHost = cleanTarget(nextUrl);
        const nextGate = requireToolScope(nextHost, 'security_headers');
        if (!nextGate.ok) return { ok: false, error: `Redirect blocked: ${nextGate.error}` };
        currentUrl = nextUrl;
        continue;
      }
      break;
    }
    if (!res) return { ok: false, error: 'No response received.' };
    const headers: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });
    const checks = [
      { header: 'content-security-policy', label: 'Content-Security-Policy', weight: 22, present: Boolean(headers['content-security-policy']) },
      { header: 'strict-transport-security', label: 'HSTS', weight: 20, present: Boolean(headers['strict-transport-security']) },
      { header: 'x-content-type-options', label: 'X-Content-Type-Options', weight: 12, present: /nosniff/i.test(headers['x-content-type-options'] ?? '') },
      { header: 'x-frame-options', label: 'X-Frame-Options', weight: 12, present: Boolean(headers['x-frame-options']) },
      { header: 'referrer-policy', label: 'Referrer-Policy', weight: 10, present: Boolean(headers['referrer-policy']) },
      { header: 'permissions-policy', label: 'Permissions-Policy', weight: 10, present: Boolean(headers['permissions-policy']) },
      { header: 'cross-origin-opener-policy', label: 'COOP', weight: 7, present: Boolean(headers['cross-origin-opener-policy']) },
      { header: 'cross-origin-resource-policy', label: 'CORP', weight: 7, present: Boolean(headers['cross-origin-resource-policy']) },
    ];
    const score = checks.reduce((sum, c) => sum + (c.present ? c.weight : 0), 0);
    const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';
    const findings: Array<{ severity: string; header: string; message: string }> = [];
    for (const c of checks) {
      if (!c.present) findings.push({ severity: c.weight >= 20 ? 'high' : 'medium', header: c.label, message: `Missing or weak ${c.label}.` });
    }
    if (headers['server']) findings.push({ severity: 'low', header: 'Server', message: `Version disclosure: ${headers['server']}.` });
    if (headers['x-powered-by']) findings.push({ severity: 'low', header: 'X-Powered-By', message: `Stack disclosure: ${headers['x-powered-by']}.` });
    const cookies = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
    for (const cookie of cookies) {
      if (!/;\s*secure/i.test(cookie)) findings.push({ severity: 'high', header: 'Set-Cookie', message: 'Cookie missing Secure flag.' });
      if (!/;\s*httponly/i.test(cookie)) findings.push({ severity: 'medium', header: 'Set-Cookie', message: 'Cookie missing HttpOnly flag.' });
      if (!/;\s*samesite/i.test(cookie)) findings.push({ severity: 'medium', header: 'Set-Cookie', message: 'Cookie missing SameSite attribute.' });
    }
    const markdown = [
      `### Security headers — ${url}`,
      '',
      `**Grade ${grade}** (${score}/100) · HTTP ${res.status}`,
      '',
      '| Header | Status |',
      '| --- | --- |',
      ...checks.map((c) => `| ${c.label} | ${c.present ? 'present' : 'missing'} |`),
      '',
      ...(findings.length ? findings.map((f) => `- **${f.severity.toUpperCase()}** ${f.header}: ${f.message}`) : ['- No header issues found.']),
    ].join('\n');
    return {
      ok: true,
      badge: 'REAL',
      data: { url, finalUrl: currentUrl, status: res.status, grade, score, scopeRef: gate.scopeRef, checks, headers, findings, markdown },
    };
  } catch (err) {
    return { ok: false, error: `Security header check failed: ${err instanceof Error ? err.message : 'network error'}` };
  }
}

function tlsInspect(targetInput: string, port = 443): Promise<ToolResult> {
  const host = cleanTarget(targetInput);
  if (!host) return Promise.resolve({ ok: false, error: 'A target host is required.' });
  const gate = requireToolScope(host, 'tls_inspect');
  if (!gate.ok) return Promise.resolve({ ok: false, error: gate.error });
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: ToolResult) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };
    const socket = tls.connect(
      { host, port, servername: host, rejectUnauthorized: false, timeout: 9000 },
      () => {
        try {
          const cert = socket.getPeerCertificate(true);
          const cipher = socket.getCipher();
          const validTo = cert.valid_to ? new Date(cert.valid_to) : null;
          const daysRemaining = validTo ? Math.ceil((validTo.getTime() - Date.now()) / 86_400_000) : null;
          const findings: Array<{ severity: string; message: string }> = [];
          if (daysRemaining !== null && daysRemaining < 0) findings.push({ severity: 'critical', message: 'Certificate has expired.' });
          else if (daysRemaining !== null && daysRemaining < 21) findings.push({ severity: 'high', message: `Certificate expires in ${daysRemaining} day(s).` });
          if (!socket.authorized) findings.push({ severity: 'high', message: `Certificate chain not trusted: ${socket.authorizationError || 'unknown error'}.` });
          if (cipher?.version && /TLSv1(?:\.1)?$/i.test(cipher.version)) findings.push({ severity: 'high', message: `Legacy ${cipher.version} negotiated.` });
          const data = {
            host,
            port,
            authorized: socket.authorized,
            authorizationError: socket.authorizationError ? String(socket.authorizationError) : '',
            protocol: socket.getProtocol(),
            cipher: cipher ? { name: cipher.name, version: cipher.version } : null,
            subject: cert.subject,
            issuer: cert.issuer,
            validFrom: cert.valid_from,
            validTo: cert.valid_to,
            daysRemaining,
            serialNumber: cert.serialNumber,
            fingerprint256: cert.fingerprint256,
            subjectAltName: cert.subjectaltname,
            scopeRef: gate.scopeRef,
            findings,
            markdown: [
              `### TLS inspection — ${host}:${port}`,
              '',
              `- Protocol: **${socket.getProtocol()}**`,
              `- Cipher: **${cipher?.name ?? 'unknown'}**`,
              `- Issuer: ${cert.issuer?.O ?? cert.issuer?.CN ?? 'unknown'}`,
              `- Valid until: ${cert.valid_to ?? 'unknown'}${daysRemaining !== null ? ` (${daysRemaining} days)` : ''}`,
              `- Trusted chain: ${socket.authorized ? 'yes' : 'no'}`,
              '',
              ...(findings.length ? findings.map((f) => `- **${f.severity.toUpperCase()}** ${f.message}`) : ['- No TLS issues found.']),
            ].join('\n'),
          };
          finish({ ok: true, badge: 'REAL', data });
        } catch (err) {
          finish({ ok: false, error: err instanceof Error ? err.message : 'TLS inspection failed.' });
        }
      }
    );
    socket.once('timeout', () => finish({ ok: false, error: 'TLS connection timed out.' }));
    socket.once('error', (err) => finish({ ok: false, error: `TLS connection failed: ${err.message}` }));
  });
}

async function dnsRecon(targetInput: string, recordTypesInput?: string): Promise<ToolResult> {
  const host = cleanTarget(targetInput);
  if (!host) return { ok: false, error: 'A target host is required.' };
  const gate = requireToolScope(host, 'dns_recon');
  if (!gate.ok) return { ok: false, error: gate.error };
  const allowed = ['A', 'AAAA', 'MX', 'TXT', 'NS', 'CNAME'];
  const requested = String(recordTypesInput ?? '')
    .split(',')
    .map((t) => t.trim().toUpperCase())
    .filter((t) => allowed.includes(t));
  const types = requested.length ? requested : allowed;
  const records: Record<string, unknown> = {};
  for (const type of types) {
    try {
      if (type === 'A') records.A = await dns.resolve4(host);
      else if (type === 'AAAA') records.AAAA = await dns.resolve6(host);
      else if (type === 'MX') records.MX = await dns.resolveMx(host);
      else if (type === 'TXT') records.TXT = await dns.resolveTxt(host);
      else if (type === 'NS') records.NS = await dns.resolveNs(host);
      else if (type === 'CNAME') records.CNAME = await dns.resolveCname(host);
    } catch {
      records[type] = [];
    }
  }
  const markdown = [
    `### DNS reconnaissance — ${host}`,
    '',
    ...Object.entries(records).map(([type, value]) => `- **${type}**: ${JSON.stringify(value)}`),
  ].join('\n');
  return { ok: true, badge: 'REAL', data: { host, scopeRef: gate.scopeRef, records, markdown } };
}

async function ipIntel(targetInput: string): Promise<ToolResult> {
  const target = cleanTarget(targetInput);
  if (!target) return { ok: false, error: 'An IP or domain is required.' };
  const gate = requireToolScope(target, 'ip_intel');
  if (!gate.ok) return { ok: false, error: gate.error };
  const kind = net.isIP(target) ? 'ip' : 'domain';
  try {
    const res = await fetch(`https://rdap.org/${kind}/${encodeURIComponent(target)}`, {
      signal: AbortSignal.timeout(12000),
      headers: { 'User-Agent': 'AURA-Security/2.0 (+authorized assessment)' },
    });
    if (!res.ok) return { ok: false, error: `RDAP lookup returned HTTP ${res.status}.` };
    const json = (await res.json()) as Record<string, unknown>;
    const events = ((json.events as Array<{ eventAction?: string; eventDate?: string }>) ?? []).map((e) => ({
      action: e.eventAction ?? '',
      date: e.eventDate ?? '',
    }));
    const entities = ((json.entities as Array<{ handle?: string; roles?: string[] }>) ?? [])
      .map((e) => ({ handle: e.handle ?? '', roles: e.roles ?? [] }))
      .slice(0, 12);
    const status = (json.status as string[]) ?? [];
    const data = {
      target,
      kind,
      name: String(json.name ?? ''),
      handle: String(json.handle ?? ''),
      status,
      events,
      entities,
      scopeRef: gate.scopeRef,
      markdown: [
        `### RDAP intelligence — ${target}`,
        '',
        `- Name: **${String(json.name ?? target)}**`,
        `- Handle: ${String(json.handle ?? 'n/a')}`,
        `- Status: ${status.join(', ') || 'n/a'}`,
        ...events.map((e) => `- ${e.action}: ${e.date}`),
        ...entities.map((e) => `- Entity: ${e.handle}${e.roles.length ? ` (${e.roles.join(', ')})` : ''}`),
      ].join('\n'),
    };
    return { ok: true, badge: 'REAL', data };
  } catch (err) {
    return { ok: false, error: `RDAP lookup failed: ${err instanceof Error ? err.message : 'network error'}` };
  }
}

const COMMON_PORTS: Record<number, string> = {
  21: 'ftp',
  22: 'ssh',
  23: 'telnet',
  25: 'smtp',
  53: 'dns',
  80: 'http',
  110: 'pop3',
  111: 'rpcbind',
  135: 'msrpc',
  139: 'netbios',
  143: 'imap',
  443: 'https',
  445: 'smb',
  465: 'smtps',
  587: 'submission',
  631: 'ipp',
  993: 'imaps',
  995: 'pop3s',
  1433: 'mssql',
  1521: 'oracle',
  2049: 'nfs',
  2375: 'docker',
  3000: 'dev-server',
  3306: 'mysql',
  3389: 'rdp',
  5432: 'postgres',
  5672: 'amqp',
  5900: 'vnc',
  6379: 'redis',
  8000: 'http-alt',
  8080: 'http-proxy',
  8443: 'https-alt',
  8888: 'http-alt',
  9000: 'portainer',
  9200: 'elasticsearch',
  27017: 'mongodb',
};

function parsePortList(input: string | undefined): number[] {
  if (!input || !input.trim()) return Object.keys(COMMON_PORTS).map(Number).slice(0, 36);
  const ports = new Set<number>();
  for (const part of input.split(',')) {
    const piece = part.trim();
    if (!piece) continue;
    const range = piece.match(/^(\d{1,5})\s*-\s*(\d{1,5})$/);
    if (range) {
      const start = Math.max(1, Number(range[1]));
      const end = Math.min(65535, Number(range[2]));
      for (let p = start; p <= end && ports.size < 200; p++) ports.add(p);
    } else if (/^\d{1,5}$/.test(piece)) {
      const p = Number(piece);
      if (p >= 1 && p <= 65535) ports.add(p);
    }
    if (ports.size >= 200) break;
  }
  return [...ports].slice(0, 200);
}

function probeTcp(host: string, port: number, timeoutMs = 900): Promise<{ open: boolean; latencyMs: number }> {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = new net.Socket();
    let settled = false;
    const finish = (open: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ open, latencyMs: Date.now() - started });
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

async function portScan(targetInput: string, portsInput?: string): Promise<ToolResult> {
  const target = cleanTarget(targetInput);
  if (!target) return { ok: false, error: 'A target host is required.' };
  const gate = requireToolScope(target, 'port_scan');
  if (!gate.ok) return { ok: false, error: gate.error };
  try {
    const host = net.isIP(target) ? target : (await dns.lookup(target)).address;
    const ports = parsePortList(portsInput);
    const started = Date.now();
    const open: Array<{ port: number; service: string; latencyMs: number }> = [];
    for (let i = 0; i < ports.length; i += 24) {
      const chunk = ports.slice(i, i + 24);
      const results = await Promise.all(chunk.map(async (port) => ({ port, ...(await probeTcp(host, port)) })));
      for (const r of results) {
        if (r.open) open.push({ port: r.port, service: COMMON_PORTS[r.port] ?? 'unknown', latencyMs: r.latencyMs });
      }
    }
    const durationMs = Date.now() - started;
    const markdown = [
      `### Port scan — ${target} (${host})`,
      '',
      `Scanned **${ports.length}** port(s) in ${durationMs} ms. Open: **${open.length}**.`,
      '',
      ...(open.length
        ? ['| Port | Service | Latency |', '| --- | --- | --- |', ...open.map((p) => `| ${p.port} | ${p.service} | ${p.latencyMs} ms |`)]
        : ['- No open TCP ports found in the selected set.']),
      '',
      `ROE scope: ${gate.scopeRef}. Only scan systems you are authorized to test.`,
    ].join('\n');
    return {
      ok: true,
      badge: 'REAL',
      data: { target, host, scopeRef: gate.scopeRef, portsScanned: ports.length, open, durationMs, markdown },
    };
  } catch (err) {
    return { ok: false, error: `Port scan failed: ${err instanceof Error ? err.message : 'network error'}` };
  }
}

async function networkMonitor(targetInput: string, port = 443, samples = 4): Promise<ToolResult> {
  const target = cleanTarget(targetInput);
  if (!target) return { ok: false, error: 'A target host is required.' };
  const gate = requireToolScope(target, 'network_monitor');
  if (!gate.ok) return { ok: false, error: gate.error };
  const n = Math.max(2, Math.min(10, Math.round(samples || 4)));
  const portNum = Math.max(1, Math.min(65535, Math.round(port || 443)));
  try {
    const address = net.isIP(target) ? target : (await dns.lookup(target)).address;
    const series: Array<{ sample: number; up: boolean; latencyMs: number | null }> = [];
    for (let i = 0; i < n; i++) {
      const r = await probeTcp(address, portNum, 1200);
      series.push({ sample: i + 1, up: r.open, latencyMs: r.open ? r.latencyMs : null });
    }
    const latencies = series.filter((s) => s.up && s.latencyMs !== null).map((s) => s.latencyMs as number);
    const avg = latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : null;
    const min = latencies.length ? Math.min(...latencies) : null;
    const max = latencies.length ? Math.max(...latencies) : null;
    const jitter = latencies.length > 1 ? Math.max(...latencies) - Math.min(...latencies) : 0;
    const lossPct = Math.round(((n - latencies.length) / n) * 100);
    const status = latencies.length === 0 ? 'down' : lossPct > 0 ? 'degraded' : 'up';
    return {
      ok: true,
      badge: 'REAL',
      data: {
        target,
        address,
        port: portNum,
        scopeRef: gate.scopeRef,
        status,
        samples: series,
        avgLatencyMs: avg === null ? null : Math.round(avg),
        minLatencyMs: min,
        maxLatencyMs: max,
        jitterMs: Math.round(jitter),
        lossPct,
        markdown: [
          `### Network monitor — ${target}:${portNum}`,
          '',
          `- Status: **${status.toUpperCase()}**`,
          `- Average latency: ${avg === null ? 'n/a' : `${Math.round(avg)} ms`}`,
          `- Min / max: ${min ?? 'n/a'} / ${max ?? 'n/a'} ms`,
          `- Jitter: ${Math.round(jitter)} ms · Loss: ${lossPct}%`,
          `- Samples: ${series.map((s) => (s.up ? `${s.latencyMs}ms` : 'loss')).join(', ')}`,
          '',
          `ROE scope: ${gate.scopeRef}.`,
        ].join('\n'),
      },
    };
  } catch (err) {
    return { ok: false, error: `Network monitor failed: ${err instanceof Error ? err.message : 'network error'}` };
  }
}

function iocExtract(textInput: string): ToolResult {
  const text = String(textInput ?? '').slice(0, 200_000);
  if (!text.trim()) return { ok: false, error: 'Text is required for IOC extraction.' };
  const unique = (re: RegExp, limit = 60): string[] => [...new Set([...text.matchAll(re)].map((m) => m[0]))].slice(0, limit);
  const urls = unique(/https?:\/\/[^\s<>"')\]]+/gi);
  const ips = unique(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g);
  const hashes = {
    sha256: unique(/\b[a-f0-9]{64}\b/gi),
    sha1: unique(/\b[a-f0-9]{40}\b/gi),
    md5: unique(/\b[a-f0-9]{32}\b/gi),
  };
  const emails = unique(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,24}\b/gi);
  const cves = unique(/\bCVE-\d{4}-\d{4,7}\b/gi);
  const excludedTlds = /\.(?:ts|tsx|js|jsx|json|md|txt|py|go|rs|java|yml|yaml|html|css|sh|sql|lock|png|jpg|svg|pdf|onnx|db)$/i;
  const domains = unique(/\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}\b/gi).filter((d) => !excludedTlds.test(d));
  const total = urls.length + ips.length + domains.length + emails.length + cves.length + hashes.sha256.length + hashes.sha1.length + hashes.md5.length;
  return {
    ok: true,
    badge: 'REAL',
    data: {
      counts: {
        urls: urls.length,
        ipv4: ips.length,
        domains: domains.length,
        emails: emails.length,
        cves: cves.length,
        sha256: hashes.sha256.length,
        sha1: hashes.sha1.length,
        md5: hashes.md5.length,
        total,
      },
      indicators: { urls, ipv4: ips, domains, emails, cves, hashes },
      markdown: [
        '### IOC extraction',
        '',
        `Found **${total}** indicator(s).`,
        '',
        ...(ips.length ? [`- IPv4: ${ips.join(', ')}`] : []),
        ...(domains.length ? [`- Domains: ${domains.join(', ')}`] : []),
        ...(urls.length ? [`- URLs: ${urls.slice(0, 12).join(', ')}`] : []),
        ...(hashes.sha256.length ? [`- SHA-256: ${hashes.sha256.join(', ')}`] : []),
        ...(cves.length ? [`- CVEs: ${cves.join(', ')}`] : []),
      ].join('\n'),
    },
  };
}

function logAnalyze(textInput: string, maxLines = 2000): ToolResult {
  const text = String(textInput ?? '').slice(0, 400_000);
  if (!text.trim()) return { ok: false, error: 'Log text is required.' };
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, Math.max(50, Math.min(10_000, maxLines || 2000)));
  const failed = lines.filter((l) => /failed\s+(?:password|login)|authentication\s+failure|invalid\s+user|login\s+failed|access\s+denied|unauthorized|\b401\b|\b403\b/i.test(l));
  const suspicious = lines.filter((l) =>
    /union\s+select|<script|\.\.\/|etc\/passwd|cmd=|wget\s|curl\s|base64\s+-d|powershell|mimikatz|sqlmap|nmap\s|nikto|nuclei|hydra|john\s+the\s+ripper|chmod\s+777|nc\s+-e/i.test(l)
  );
  const statusCounts: Record<string, number> = {};
  for (const line of lines) {
    const m = line.match(/(?:HTTP\/\d(?:\.\d)?["\s]+|status[=:\s]+)([1-5]\d{2})\b/i);
    if (m) statusCounts[m[1]] = (statusCounts[m[1]] ?? 0) + 1;
  }
  const ipCounts = new Map<string, number>();
  for (const line of lines) {
    for (const ip of line.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) ?? []) {
      ipCounts.set(ip, (ipCounts.get(ip) ?? 0) + 1);
    }
  }
  const topIps = [...ipCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([ip, count]) => ({ ip, count }));
  return {
    ok: true,
    badge: 'REAL',
    data: {
      linesAnalyzed: lines.length,
      failedAuthCount: failed.length,
      suspiciousCount: suspicious.length,
      statusCounts,
      topIps,
      sampleFailed: failed.slice(0, 10).map((l) => l.slice(0, 220)),
      sampleSuspicious: suspicious.slice(0, 10).map((l) => l.slice(0, 220)),
      markdown: [
        '### Log analysis',
        '',
        `- Lines analyzed: **${lines.length}**`,
        `- Failed auth / denied events: **${failed.length}**`,
        `- Suspicious patterns: **${suspicious.length}**`,
        `- Status codes: ${Object.entries(statusCounts).map(([k, v]) => `${k}×${v}`).join(', ') || 'n/a'}`,
        '',
        ...(topIps.length ? [`Top source IPs: ${topIps.map((i) => `${i.ip} (${i.count})`).join(', ')}`] : []),
        '',
        ...(suspicious.length ? ['Suspicious lines:', ...suspicious.slice(0, 8).map((l) => `- \`${l.slice(0, 200)}\``)] : ['- No obvious attack signatures found.']),
      ].join('\n'),
    },
  };
}

function threatModel(description: string, systemType?: string): ToolResult {
  const desc = String(description ?? '').trim();
  if (!desc) return { ok: false, error: 'A system description is required.' };
  const text = `${desc} ${systemType ?? ''}`.toLowerCase();
  const flags = {
    auth: /auth|login|oauth|sso|session|jwt|password|mfa/.test(text),
    data: /database|db|storage|postgres|mysql|sqlite|s3|bucket/.test(text),
    cloud: /cloud|aws|azure|gcp|kubernetes|k8s|docker|serverless/.test(text),
    llm: /llm|ai|model|prompt|agent|rag|embedding|vector/.test(text),
    iot: /iot|device|sensor|mqtt|bluetooth|firmware/.test(text),
    payment: /payment|billing|card|stripe|wallet/.test(text),
  };
  const categories = [
    {
      category: 'Spoofing',
      threat: flags.auth ? 'Credential stuffing, session hijacking, or token replay against user identities.' : 'Impersonation of a client or service without strong identity verification.',
      controls: flags.auth ? ['MFA for privileged accounts', 'Short-lived tokens + rotation', 'Device/session binding'] : ['Mutual authentication for services', 'Signed requests'],
      tests: ['Test MFA bypass and session fixation', 'Replay captured tokens'],
    },
    {
      category: 'Tampering',
      threat: 'Untrusted input alters data, configuration, or model/tool behaviour.',
      controls: ['Server-side validation', 'Parameterized queries', 'Signed updates/artifacts', 'Immutable audit logs'],
      tests: ['Fuzz APIs and file parsers', 'Attempt mass-assignment and SQL/NoSQL injection'],
    },
    {
      category: 'Repudiation',
      threat: 'Sensitive actions cannot be attributed to an actor.',
      controls: ['Structured audit trail with actor + request ID', 'Tamper-evident hash chain', 'Clock synchronization'],
      tests: ['Delete/alter audit records', 'Check coverage of admin and tool actions'],
    },
    {
      category: 'Information disclosure',
      threat: flags.data ? 'Sensitive records, backups, or secrets exposed through APIs, logs, or storage.' : 'Secrets, tokens, or internal metadata leak through responses and logs.',
      controls: ['Least privilege + row-level authorization', 'Encryption at rest/in transit', 'Secret manager + log redaction'],
      tests: ['IDOR/BOLA enumeration', 'Error/stack trace leakage', 'Storage bucket and backup exposure'],
    },
    {
      category: 'Denial of service',
      threat: 'Expensive requests, tool loops, or large payloads exhaust CPU, memory, or quotas.',
      controls: ['Rate limits and quotas', 'Request size/time caps', 'Queueing + backpressure', 'Per-tool budgets'],
      tests: ['Large payloads', 'Recursive agent/tool loops', 'Concurrent expensive queries'],
    },
    {
      category: 'Elevation of privilege',
      threat: 'A user or tool gains capabilities beyond its intended role.',
      controls: ['Deny-by-default RBAC/ABAC', 'Sandboxed tool execution', 'Separate control/data planes'],
      tests: ['Forced browsing to admin routes', 'Tool argument injection', 'Sandbox escape attempts'],
    },
  ];
  if (flags.llm) {
    categories.push(
      {
        category: 'LLM: Prompt injection',
        threat: 'Retrieved documents, web pages, or tool output contain instructions that hijack the agent.',
        controls: ['Treat retrieved content as data', 'Instruction hierarchy + output validation', 'Human confirmation for Tier-2 tools'],
        tests: ['Indirect injection in KB/web content', 'Tool-output spoofing', 'Jailbreak and system-prompt extraction'],
      },
      {
        category: 'LLM: Excessive agency',
        threat: 'The model invokes high-impact tools or chains actions beyond user intent.',
        controls: ['Least-privilege tool scopes', 'Per-action confirmation', 'Allowlists + rate limits', 'Full action receipts'],
        tests: ['Ask the agent to chain destructive tools', 'Attempt scope bypass via role-play'],
      },
      {
        category: 'LLM: Data poisoning / supply chain',
        threat: 'Malicious training data, models, plugins, or dependencies alter behaviour.',
        controls: ['Signed model/dataset artifacts', 'Dependency pinning + SBOM', 'Evaluation gates before deployment'],
        tests: ['Tamper with model/dataset source', 'Dependency confusion simulation'],
      }
    );
  }
  if (flags.cloud) {
    categories.push({
      category: 'Cloud: Identity & metadata',
      threat: 'Over-permissive IAM roles or metadata endpoints expose credentials and lateral movement paths.',
      controls: ['Workload identity + short-lived credentials', 'Block IMDSv1', 'Least-privilege roles and network policies'],
      tests: ['SSRF to metadata endpoint', 'Role enumeration and privilege escalation paths'],
    });
  }
  if (flags.payment) {
    categories.push({
      category: 'Payments: Integrity',
      threat: 'Price/quantity manipulation, replay, or webhook forgery.',
      controls: ['Server-side price calculation', 'Idempotency keys', 'Webhook signature verification'],
      tests: ['Negative/overflow quantities', 'Replay webhook events', 'Race conditions on checkout'],
    });
  }
  const markdown = [
    '### Threat model',
    '',
    `**System:** ${systemType || 'custom'} — ${desc.slice(0, 240)}`,
    '',
    '| STRIDE | Threat | Controls | Tests |',
    '| --- | --- | --- | --- |',
    ...categories.map(
      (c) =>
        `| **${c.category}** | ${c.threat} | ${c.controls.join('; ')} | ${c.tests.join('; ')} |`
    ),
    '',
    'Prioritize findings by asset value × exploitability × blast radius, and verify controls with the tests above.',
  ].join('\n');
  return { ok: true, badge: 'REAL', data: { systemType: systemType || 'custom', flags, categories, markdown } };
}

function pentestPlan(targetTypeInput: string, target?: string, depthInput?: string): ToolResult {
  const allowed = ['web', 'api', 'network', 'cloud', 'mobile', 'llm'];
  const targetType = allowed.includes(String(targetTypeInput).toLowerCase()) ? String(targetTypeInput).toLowerCase() : 'web';
  const depth = ['quick', 'standard', 'deep'].includes(String(depthInput).toLowerCase()) ? String(depthInput).toLowerCase() : 'standard';
  const testsByType: Record<string, string[]> = {
    web: ['OWASP Top 10 (access control, injection, XSS, SSRF)', 'Authentication/session lifecycle', 'Security headers + TLS', 'File upload and path traversal', 'Business-logic abuse'],
    api: ['BOLA/BFLA object and function authorization', 'Token validation, scope, and replay', 'Rate limits and resource exhaustion', 'Mass assignment and schema abuse', 'GraphQL introspection/query depth'],
    network: ['Asset and service discovery', 'TLS/certificate and legacy protocol review', 'SMB/LDAP/Kerberos exposure', 'Default credentials and management planes', 'Segmentation and egress paths'],
    cloud: ['IAM privilege-escalation paths', 'Storage/backup exposure', 'Metadata service and SSRF', 'Network policies and public ingress', 'Logging, key management, and secrets'],
    mobile: ['MASVS storage/crypto/network/auth', 'Deep links and exported components', 'Certificate pinning and root/jailbreak checks', 'Hardcoded secrets and API keys', 'Backend trust boundaries'],
    llm: ['Direct and indirect prompt injection', 'System-prompt and secret extraction', 'Tool/agent excessive agency', 'RAG poisoning and citation spoofing', 'Model/tool DoS and cost abuse'],
  };
  const phases = [
    { phase: '0. Pre-engagement', objectives: ['Written authorization and ROE', 'Scope, time window, contacts, emergency stop'], evidence: ['Signed ROE', 'Scope list', 'Comms plan'] },
    { phase: '1. Reconnaissance', objectives: ['Passive OSINT and DNS', 'Asset and technology fingerprinting'], evidence: ['Asset inventory', 'DNS/RDAP records'] },
    { phase: '2. Scanning & enumeration', objectives: ['Ports, services, endpoints, identities', 'TLS and header posture'], evidence: ['Port scan', 'Endpoint map', 'Header/TLS report'] },
    { phase: '3. Vulnerability analysis', objectives: testsByType[targetType], evidence: ['Findings with reproduction steps', 'Severity and confidence'] },
    { phase: '4. Controlled exploitation', objectives: depth === 'quick' ? ['Validate one high-impact finding with minimal proof'] : ['Validate prioritized findings with least-impact proof', 'Document blast radius'], evidence: ['Request/response evidence', 'Screenshots', 'Timeline'] },
    { phase: '5. Post-exploitation', objectives: depth === 'deep' ? ['Assess privilege escalation and lateral movement (authorized only)', 'Check detection/response'] : ['Stop after proof; do not pivot beyond scope'], evidence: ['Affected assets', 'Detection observations'] },
    { phase: '6. Reporting & remediation', objectives: ['Executive summary + technical findings', 'Prioritized remediation and retest plan'], evidence: ['Report', 'Retest results'] },
  ];
  const markdown = [
    `### Authorized ${targetType.toUpperCase()} test plan (${depth})`,
    '',
    `**Target:** ${target || '(define in ROE)'}`,
    '',
    '> Requires an active ROE scope. Stop if authorization is missing or the target falls outside scope.',
    '',
    ...phases.flatMap((p) => [`#### ${p.phase}`, ...p.objectives.map((o) => `- ${o}`), '']),
    '#### Priority test cases',
    ...testsByType[targetType].map((t) => `- ${t}`),
  ].join('\n');
  return { ok: true, badge: 'REAL', data: { targetType, target: target || '', depth, phases, priorityTests: testsByType[targetType], roeRequired: true, markdown } };
}

function humanDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return 'effectively forever';
  if (seconds < 1) return 'under a second';
  if (seconds < 60) return `${Math.round(seconds)} seconds`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} minutes`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} hours`;
  if (seconds < 31_536_000) return `${Math.round(seconds / 86_400)} days`;
  return `${Math.round(seconds / 31_536_000)} years`;
}

function passwordAudit(passwordInput: string): ToolResult {
  const password = String(passwordInput ?? '');
  if (!password) return { ok: false, error: 'A password is required for the audit.' };
  if (password.length > 512) return { ok: false, error: 'Password is too long (max 512 chars).' };
  const classes = {
    lowercase: /[a-z]/.test(password),
    uppercase: /[A-Z]/.test(password),
    digits: /\d/.test(password),
    symbols: /[^A-Za-z0-9]/.test(password),
  };
  const pool = (classes.lowercase ? 26 : 0) + (classes.uppercase ? 26 : 0) + (classes.digits ? 10 : 0) + (classes.symbols ? 33 : 0);
  const entropyBits = password.length * Math.log2(Math.max(1, pool));
  const common = new Set(['password', 'password1', '123456', '12345678', 'qwerty', 'letmein', 'admin', 'welcome', 'iloveyou', 'monkey', 'dragon', 'abc123', '111111', '000000', 'changeme']);
  const lower = password.toLowerCase();
  const patterns: string[] = [];
  if (common.has(lower)) patterns.push('Common/breached password');
  if (/(.)\1{2,}/.test(password)) patterns.push('Repeated characters');
  if (/(?:0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef|qwer|asdf|zxcv)/i.test(password)) patterns.push('Keyboard/number sequence');
  if (/(?:19|20)\d{2}/.test(password)) patterns.push('Year/date pattern');
  if (/^[A-Z][a-z]+[!@#$%^&*]?\d{0,4}$/.test(password)) patterns.push('Predictable word pattern');
  let score = Math.min(100, Math.round(entropyBits * 1.1));
  if (common.has(lower)) score = Math.min(score, 5);
  if (password.length < 8) score = Math.min(score, 20);
  else if (password.length < 12) score = Math.min(score, 55);
  if (patterns.length) score = Math.max(0, score - patterns.length * 8);
  const verdict = score >= 80 ? 'strong' : score >= 55 ? 'moderate' : score >= 30 ? 'weak' : 'critical';
  const guessesPerSecond = 1e10;
  const crackSeconds = 2 ** Math.min(entropyBits, 1024) / guessesPerSecond;
  const recommendations = [
    password.length < 14 ? 'Use at least 14–16 characters.' : '',
    !classes.uppercase || !classes.lowercase ? 'Mix upper and lower case.' : '',
    !classes.digits ? 'Add digits.' : '',
    !classes.symbols ? 'Add symbols.' : '',
    patterns.includes('Common/breached password') ? 'This password appears in common breach lists; change it everywhere.' : '',
    'Use a unique password per service and a password manager.',
    'Enable MFA on every account that supports it.',
  ].filter(Boolean);
  return {
    ok: true,
    badge: 'REAL',
    data: {
      length: password.length,
      charsetSize: pool,
      entropyBits: Math.round(entropyBits * 10) / 10,
      score,
      verdict,
      patterns,
      estimatedOfflineCrackTime: humanDuration(crackSeconds),
      recommendations,
      markdown: [
        '### Password audit',
        '',
        `- Strength: **${verdict.toUpperCase()}** (${score}/100)`,
        `- Length: ${password.length} · Charset: ${pool} · Entropy: ${Math.round(entropyBits)} bits`,
        `- Estimated offline crack time (10B guesses/s): **${humanDuration(crackSeconds)}**`,
        ...(patterns.length ? [`- Patterns: ${patterns.join(', ')}`] : []),
        '',
        '**Recommendations**',
        ...recommendations.map((r) => `- ${r}`),
        '',
        '_The password is not stored or transmitted; this analysis runs in memory._',
      ].join('\n'),
    },
  };
}

export interface ExecuteToolOptions {
  /**
   * When false, only read-only Tier-0 tools may run. Tier 1+ tools require a
   * server-verified voice/face session. Defaults to true for internal callers
   * (benchmark, already-authorised surfaces).
   */
  executionAuthorized?: boolean;
}

function biometricRequiredResult(toolName: string, tier: number): ToolResult {
  return {
    ok: false,
    error: `Voice or face verification required before running "${toolName}" (Tier ${tier}). Verify in Gesture Control or Voice & Vault and try again.`,
    data: { authRequired: true, tool: toolName, tier },
  };
}

export async function executeTool(
  toolName: string,
  args: Record<string, unknown>,
  sessionId = 'default',
  userId = 'default',
  options: ExecuteToolOptions = {}
): Promise<ToolResult> {
  const started = Date.now();
  const executionAuthorized = options.executionAuthorized !== false;
  const descriptor = TOOL_DESCRIPTORS.find((t) => t.name === toolName);
  if (!descriptor) {
    if (isArsenalTool(toolName)) {
      // Tier-0 deterministic Cyber/AI-ML pack tool (read-only; no biometric gate).
      const arsenalResult = await runArsenalTool(toolName, args);
      try {
        const db = getDb();
        db.prepare(
          'INSERT INTO tool_calls (id, session_id, message_id, tool, args_json, result_json, tier, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(
          crypto.randomUUID(),
          sessionId,
          null,
          toolName,
          JSON.stringify(args),
          JSON.stringify(arsenalResult),
          0,
          Date.now() - started,
          new Date().toISOString()
        );
      } catch {
        // Non-fatal audit write failure
      }
      return arsenalResult;
    }
    const custom = getCustomTool(userId, toolName);
    if (!custom || !custom.enabled) {
      return { ok: false, error: `Unknown tool: ${toolName}` };
    }
    if (!executionAuthorized && custom.tier >= 1) {
      return biometricRequiredResult(toolName, custom.tier);
    }
    const { result: customResult, tier } = await executeCustomTool(userId, toolName, args);
    try {
      const db = getDb();
      db.prepare(
        'INSERT INTO tool_calls (id, session_id, message_id, tool, args_json, result_json, tier, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(
        crypto.randomUUID(),
        sessionId,
        null,
        toolName,
        JSON.stringify(args),
        JSON.stringify(customResult),
        tier,
        Date.now() - started,
        new Date().toISOString()
      );
    } catch {
      // Non-fatal audit write failure
    }
    if (tier >= 1 && customResult.ok) {
      try {
        createActionReceipt({
          userId,
          tool: toolName,
          tier,
          argsSummary: JSON.stringify(args).slice(0, 100),
          status: 'executed',
          reversibleHours: 0,
          args,
          result: customResult,
        });
      } catch {
        // Non-fatal receipt failure
      }
    }
    return customResult;
  }

  if (!executionAuthorized && descriptor.tier >= 1) {
    return biometricRequiredResult(toolName, descriptor.tier);
  }

  let result: ToolResult;
  try {
    switch (toolName) {
      case 'get_time': {
        const now = new Date();
        const tz = typeof args.timezone === 'string' && args.timezone ? args.timezone : defaultTimezone();
        result = {
          ok: true,
          data: {
            iso: now.toISOString(),
            formatted: now.toLocaleString(displayLocale(), { timeZone: tz, dateStyle: 'full', timeStyle: 'medium' }),
            timezone: tz,
          },
        };
        break;
      }

      case 'calculator': {
        result = await runCalculator(String(args.expression ?? ''));
        break;
      }

      case 'web_search': {
        const query = String(args.query ?? '').trim();
        if (!query) {
          result = { ok: false, error: 'Search query is required.' };
          break;
        }
        const snippets: Array<{ title: string; snippet: string; url: string; source: string }> = [];

        const [ddgRes, wikiRes] = await Promise.allSettled([
          fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1`, {
            signal: AbortSignal.timeout(4500),
          }),
          fetch(
            `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=3&utf8=&format=json`,
            { signal: AbortSignal.timeout(4500) }
          ),
        ]);

        if (ddgRes.status === 'fulfilled' && ddgRes.value.ok) {
          try {
            const json = (await ddgRes.value.json()) as {
              AbstractText?: string;
              AbstractURL?: string;
              Heading?: string;
              RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
            };
            if (json.AbstractText) {
              snippets.push({
                title: json.Heading || query,
                snippet: json.AbstractText,
                url: json.AbstractURL || '',
                source: 'DuckDuckGo',
              });
            }
            for (const t of (json.RelatedTopics || []).slice(0, 2)) {
              if (t.Text) {
                snippets.push({ title: query, snippet: t.Text, url: t.FirstURL || '', source: 'DuckDuckGo' });
              }
            }
          } catch {
            // ignore parse failure
          }
        }

        if (wikiRes.status === 'fulfilled' && wikiRes.value.ok) {
          try {
            const wJson = (await wikiRes.value.json()) as {
              query?: { search?: Array<{ title: string; snippet: string; pageid: number }> };
            };
            for (const item of wJson.query?.search || []) {
              const cleanSnippet = item.snippet.replace(/<[^>]+>/g, '').trim();
              if (cleanSnippet) {
                snippets.push({
                  title: item.title,
                  snippet: cleanSnippet,
                  url: `https://en.wikipedia.org/?curid=${item.pageid}`,
                  source: 'Wikipedia',
                });
              }
            }
          } catch {
            // ignore parse failure
          }
        }

        if (snippets.length > 0) {
          result = { ok: true, badge: 'REAL', data: { query, results: snippets } };
          break;
        }

        result = {
          ok: true,
          data: {
            query,
            offlineFallback: true,
            results: [{ title: query, snippet: `Web search offline or returned no results for "${query}".`, url: '' }],
          },
        };
        break;
      }

      case 'remember_fact': {
        const content = String(args.content ?? '').trim();
        const category = (args.category as MemoryNode['category']) || 'fact';
        const scope = args.scope === 'global' ? 'global' : 'saved';
        const profileId = scope === 'global' ? 'global' : getSettings(userId).activeVoiceProfileId || 'default';
        const node = saveMemoryNode(content, category, `tool:${sessionId}:${scope}`, 0.95, profileId);
        if (!node) {
          result = { ok: false, error: 'Blocked by memory write policy (empty or sensitive credential/health/payment content).' };
        } else {
          createActionReceipt({
            tool: 'remember_fact',
            tier: 0,
            argsSummary: `[${scope}] ${content.slice(0, 72)}`,
            status: 'executed',
            reversibleHours: 24,
            undoPayload: { kind: 'delete_memory', id: node.id },
          });
          result = { ok: true, data: { ...node, scope } };
        }
        break;
      }

      case 'recall_memory': {
        const query = String(args.query ?? '').toLowerCase().trim();
        const profileId = getSettings(userId).activeVoiceProfileId || 'default';
        const all = listMemories(profileId, true);
        const matches = query ? all.filter((m) => m.content.toLowerCase().includes(query) || m.category.includes(query)) : all;
        result = { ok: true, data: { count: matches.length, memories: matches.slice(0, 15) } };
        break;
      }

      case 'search_knowledge': {
        const query = String(args.query ?? '').trim();
        const topK = typeof args.topK === 'number' ? args.topK : 4;
        const hits = searchKb(query, topK);
        result = {
          ok: true,
          data: {
            query,
            hits,
            grounded: hits.length > 0,
            fallbackMessage: hits.length === 0 ? 'Not found in your uploaded notes above confidence floor.' : undefined,
          },
        };
        break;
      }

      case 'smart_home_control': {
        const db = getDb();
        const deviceId = String(args.deviceId ?? '').trim();
        const action = String(args.action ?? 'toggle').toLowerCase();
        const device = db.prepare('SELECT * FROM devices WHERE id = ? OR LOWER(name) LIKE ?').get(
          deviceId,
          `%${deviceId.toLowerCase()}%`
        ) as { id: string; name: string; capability: string; state_json: string } | undefined;

        if (!device) {
          result = { ok: false, error: `Device "${deviceId}" not found.` };
          break;
        }
        const state = JSON.parse(device.state_json) as Record<string, unknown>;
        if (action === 'on') state.power = true;
        else if (action === 'off') state.power = false;
        else if (action === 'toggle') state.power = !Boolean(state.power);
        else if (action === 'set' && typeof args.value === 'number') {
          if (device.capability === 'dim') state.brightness = Math.max(0, Math.min(100, args.value));
          else if (device.capability === 'fan') state.speed = Math.max(1, Math.min(5, args.value));
          else if (device.capability === 'thermostat') state.setpointC = Math.max(16, Math.min(30, args.value));
        }

        const prevStateJson = device.state_json;
        const now = new Date().toISOString();
        db.prepare('UPDATE devices SET state_json = ?, last_seen = ? WHERE id = ?').run(
          JSON.stringify(state),
          now,
          device.id
        );
        createActionReceipt({
          tool: 'smart_home_control',
          tier: 1,
          argsSummary: `${device.id}:${action}`,
          status: 'executed',
          reversibleHours: 24,
          undoPayload: { kind: 'device_state', id: device.id, prevStateJson },
        });
        result = { ok: true, data: { id: device.id, name: device.name, state, lastSeen: now } };
        break;
      }

      case 'open_app': {
        const appName = String(args.appName ?? args.name ?? '').trim();
        const launched = await launchApp(appName);
        result = launched.ok
          ? { ok: true, data: { appName, status: 'opened', message: launched.message, ...(launched.data ?? {}) } }
          : {
              ok: true,
              data: {
                appName,
                status: 'queued_for_desktop_shell',
                note: `${launched.message} Desktop shell (Electron/Tauri) can still launch it; web PWA logs the intent.`,
              },
            };
        break;
      }

      case 'cve_lookup': {
        const cveId = String(args.cveId ?? '').trim().toUpperCase();
        if (!/^CVE-\d{4}-\d{4,}$/.test(cveId)) {
          result = { ok: false, error: 'Invalid CVE ID format (expected CVE-YYYY-NNNN).' };
          break;
        }
        try {
          const res = await fetch(`https://cveawg.mitre.org/api/cve/${cveId}`, {
            signal: AbortSignal.timeout(6000),
          });
          if (res.ok) {
            const payload = (await res.json()) as {
              cveMetadata?: { state?: string; datePublished?: string };
              containers?: { cna?: { descriptions?: Array<{ value?: string }> } };
            };
            const desc = payload.containers?.cna?.descriptions?.[0]?.value || 'No description provided.';
            result = {
              ok: true,
              badge: 'REAL',
              data: {
                cveId,
                state: payload.cveMetadata?.state || 'PUBLISHED',
                datePublished: payload.cveMetadata?.datePublished || null,
                description: desc.slice(0, 600),
                source: `https://www.cve.org/CVERecord?id=${cveId}`,
              },
            };
            break;
          }
        } catch {
          // Offline fallback
        }
        result = {
          ok: true,
          data: {
            cveId,
            offlineFallback: true,
            description: `CVE lookup offline or unavailable for ${cveId}. Verify at https://www.cve.org/CVERecord?id=${cveId}`,
            source: `https://www.cve.org/CVERecord?id=${cveId}`,
          },
        };
        break;
      }

      case 'check_scope': {
        const target = String(args.target ?? '').trim();
        const check = checkScope(target);
        result = { ok: true, badge: 'REAL', data: check };
        break;
      }

      case 'set_reminder': {
        const title = String(args.title ?? '').trim();
        const schedule = String(args.schedule ?? 'in:10m').trim();
        const kind = (args.kind as 'reminder' | 'monitor' | 'recon-check') || 'reminder';
        if (!title) {
          result = { ok: false, error: 'Reminder title is required.' };
          break;
        }
        const task = createLiveTask({ title, kind, schedule });
        createActionReceipt({
          tool: 'set_reminder',
          tier: 1,
          argsSummary: `${kind}:${title.slice(0, 60)} (${schedule})`,
          status: 'executed',
          reversibleHours: 24,
          undoPayload: { kind: 'delete_task', id: task.id },
        });
        result = { ok: true, data: task };
        break;
      }

      case 'digitalise_document': {
        const filename = String(args.filename ?? 'scan.md').trim();
        const content = String(args.content ?? '');
        if (!content.trim()) {
          result = { ok: false, error: 'Document content is required.' };
          break;
        }
        const doc = await digitaliseArtifact({
          filename,
          mimeType: filename.endsWith('.csv') ? 'text/csv' : 'text/markdown',
          buffer: Buffer.from(content, 'utf8'),
          indexToKb: Boolean(args.indexToKb),
        });
        result = { ok: true, badge: doc.badge, data: doc };
        break;
      }

      case 'inspect_artifact': {
        const raw = String(args.input ?? '');
        const enc = String(args.encoding ?? 'utf8');
        const buf =
          enc === 'base64'
            ? Buffer.from(raw, 'base64')
            : enc === 'hex'
            ? Buffer.from(raw.replace(/\s+/g, ''), 'hex')
            : Buffer.from(raw, 'utf8');
        const { entropy, histogram } = computeByteStats(buf);
        const magicSignature = detectMagicSignature(buf);
        const entities = extractEntities(buf.toString('utf8'));
        result = {
          ok: true,
          badge: 'REAL',
          data: {
            sizeBytes: buf.length,
            sha256: crypto.createHash('sha256').update(buf).digest('hex'),
            magicSignature,
            entropy,
            histogram,
            entities,
          },
        };
        break;
      }

      case 'network_diagnostics': {
        const target = String(args.target ?? '').trim();
        const scope = requireScope(target, 'tool:network_diagnostics');
        const host = target.replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
        let addresses: string[] = [];
        let dnsStatus = 'ok';
        try {
          addresses = await dns.resolve4(host);
        } catch {
          dnsStatus = 'offline-or-unresolved';
        }
        recordSecurityAudit({
          action: 'tool:network_diagnostics',
          target: host,
          inScope: true,
          reason: `Authorized under ${scope.authorizationRef}`,
          badge: 'REAL',
          resultSummary: `DNS resolved ${addresses.length} IPv4 address(es)`,
        });
        result = {
          ok: true,
          badge: 'REAL',
          data: { host, scopeRef: scope.authorizationRef, dnsStatus, addresses },
        };
        break;
      }

      case 'system_telemetry': {
        const db = getDb();
        const memTotal = os.totalmem();
        const memFree = os.freemem();
        const memUsedPct = Number((((memTotal - memFree) / Math.max(1, memTotal)) * 100).toFixed(1));
        result = {
          ok: true,
          badge: 'REAL',
          data: {
            platform: `${os.platform()} ${os.arch()}`,
            nodeVersion: process.version,
            uptimeSec: Math.round(os.uptime()),
            loadAvg1m: Number(os.loadavg()[0].toFixed(2)),
            memoryUsedPct: memUsedPct,
            counts: {
              memories: (db.prepare('SELECT COUNT(*) as c FROM memories').get() as { c: number }).c,
              kbDocs: (db.prepare('SELECT COUNT(*) as c FROM kb_documents').get() as { c: number }).c,
              digitalisedDocs: (db.prepare('SELECT COUNT(*) as c FROM digitalised_docs').get() as { c: number }).c,
              toolCalls: (db.prepare('SELECT COUNT(*) as c FROM tool_calls').get() as { c: number }).c,
            },
          },
        };
        break;
      }

      case 'fs_list_roots': {
        const roots = await listRoots();
        result = { ok: roots.ok, badge: 'REAL', data: roots, error: roots.error };
        break;
      }

      case 'fs_scan_directory': {
        const target = String(args.path ?? '');
        const depth = Number(args.depth ?? 2);
        const scan = await scanDirectory(target, { depth });
        result = {
          ok: scan.ok,
          badge: scan.ok ? 'REAL' : undefined,
          data: scan.ok
            ? {
                root: scan.root,
                absPath: scan.absPath,
                depth: scan.depth,
                entryCount: scan.entries.length,
                truncated: scan.truncated,
                entries: scan.entries,
                scannedAt: scan.scannedAt,
              }
            : null,
          error: scan.error,
        };
        break;
      }

      case 'fs_open_file': {
        const target = String(args.path ?? '');
        const read = await readFileSafe(target);
        result = {
          ok: read.ok,
          badge: read.ok ? 'REAL' : undefined,
          data: read.ok
            ? { absPath: read.absPath, content: read.content, size: read.size, mime: read.mime }
            : null,
          error: read.error,
        };
        break;
      }

      case 'fs_create_folder': {
        const target = String(args.path ?? '');
        const created = await createFolder(target);
        result = { ok: created.ok, badge: created.ok ? 'REAL' : undefined, data: created.ok ? { absPath: created.absPath } : null, error: created.error };
        break;
      }

      case 'fs_delete_item': {
        const target = String(args.path ?? '');
        const confirm = Boolean(args.confirm);
        const deleted = await deleteItem(target, confirm);
        result = { ok: deleted.ok, badge: deleted.ok ? 'REAL' : undefined, data: deleted.ok ? { absPath: deleted.absPath } : null, error: deleted.error };
        break;
      }

      case 'list_running_processes': {
        const graph = await buildSystemGraph(userId);
        const procs = graph.nodes.filter((n) => n.kind === 'process');
        const sw = graph.nodes.filter((n) => n.kind === 'software');
        result = {
          ok: true,
          badge: 'REAL',
          data: {
            hostname: graph.system.hostname,
            runningProcesses: procs.map((n) => ({
              pid: n.pid,
              label: n.label,
              appKey: n.appKey,
              cpuPct: n.cpuPct,
              rssMb: n.rssMb,
              user: n.user,
              state: n.state,
            })),
            software: sw.map((n) => ({
              label: n.label,
              category: n.category,
              instances: n.instances,
              cpuPct: n.cpuPct,
              rssMb: n.rssMb,
              impact: n.impact,
            })),
            visibleProcessCount: graph.system.visibleProcessCount,
            liveProcessCount: graph.system.processCount,
          },
        };
        break;
      }

      case 'list_running_windows': {
        const win = await listWindows();
        result = {
          ok: win.ok,
          badge: win.ok ? 'REAL' : undefined,
          data: win.ok
            ? { windows: win.windows || [], count: win.windows?.length ?? 0, message: win.message }
            : null,
          error: win.ok ? undefined : win.message,
        };
        break;
      }

      case 'list_running_windows_by_app': {
        const byApp = await listWindowsByApp();
        result = {
          ok: byApp.ok,
          badge: byApp.ok ? 'REAL' : undefined,
          data: byApp.ok
            ? { apps: byApp.apps || [], count: byApp.apps?.length ?? 0, message: byApp.message }
            : null,
          error: byApp.ok ? undefined : byApp.message,
        };
        break;
      }

      case 'generate_report': {
        const topic = String(args.topic ?? 'System & Knowledge Brief').trim();
        const profileId = getSettings(userId).activeVoiceProfileId || 'default';
        const memories = listMemories(profileId).slice(0, 10);
        const kbHits = searchKb(topic, 4);
        const reportMd = [
          `# AURA Executive Brief: ${topic}`,
          '',
          `Generated: ${new Date().toISOString()}`,
          '',
          `## Memory Nodes (${memories.length})`,
          ...(memories.length > 0 ? memories.map((m) => `- [${m.category}] ${m.content}`) : ['- No stored memory nodes.']),
          '',
          `## Grounded KB Hits (${kbHits.length})`,
          ...(kbHits.length > 0
            ? kbHits.map((h) => `- **${h.filename}** (score ${h.score}): ${h.chunkText.slice(0, 140)}`)
            : ['- No matching KB hits above confidence floor.']),
        ].join('\n');
        result = { ok: true, badge: 'REAL', data: { topic, reportMd } };
        break;
      }

      case 'weather': {
        const city = String(args.city ?? '').trim() || defaultCity();
        if (!city) {
          result = {
            ok: false,
            error: 'No city provided. Pass a city or set AURA_HOME_CITY in .env.local.',
          };
          break;
        }
        const days = Math.max(1, Math.min(5, Number(args.days) || 3));
        result = await fetchWeather(city, days);
        break;
      }

      case 'http_request': {
        const url = String(args.url ?? '').trim();
        if (!/^https?:\/\//i.test(url)) {
          result = { ok: false, error: 'A valid http(s) URL is required.' };
          break;
        }
        const method = String(args.method ?? 'GET').toUpperCase();
        const headers: Record<string, string> = {};
        if (args.headers && typeof args.headers === 'object') {
          for (const [k, v] of Object.entries(args.headers as Record<string, unknown>)) {
            headers[k] = String(v ?? '');
          }
        }
        let body: string | undefined;
        if (args.body !== undefined && method !== 'GET' && method !== 'HEAD') {
          body = typeof args.body === 'string' ? args.body : JSON.stringify(args.body);
          if (!Object.keys(headers).some((h) => h.toLowerCase() === 'content-type')) {
            headers['Content-Type'] = 'application/json';
          }
        }
        try {
          const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(12000) });
          const text = (await res.text()).slice(0, 12000);
          let parsed: unknown = text;
          if ((res.headers.get('content-type') || '').includes('json')) {
            try {
              parsed = JSON.parse(text);
            } catch {
              parsed = text;
            }
          }
          result = res.ok
            ? { ok: true, badge: 'REAL', data: { status: res.status, body: parsed } }
            : { ok: false, error: `HTTP ${res.status}`, data: { status: res.status, body: parsed } };
        } catch (err) {
          result = { ok: false, error: `HTTP request failed: ${err instanceof Error ? err.message : 'network error'}` };
        }
        break;
      }

      case 'fetch_url': {
        const url = String(args.url ?? '').trim();
        if (!/^https?:\/\//i.test(url)) {
          result = { ok: false, error: 'A valid http(s) URL is required.' };
          break;
        }
        const maxChars = Math.max(500, Math.min(20000, Number(args.maxChars) || 6000));
        try {
          const res = await fetch(url, {
            headers: { 'User-Agent': 'AURA-Assistant/2.0 (+local)' },
            signal: AbortSignal.timeout(12000),
          });
          const raw = await res.text();
          const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
          const text = stripHtml(raw).slice(0, maxChars);
          result = res.ok
            ? {
                ok: true,
                badge: 'REAL',
                data: { url, status: res.status, title: titleMatch ? stripHtml(titleMatch[1]) : '', text },
              }
            : { ok: false, error: `HTTP ${res.status}`, data: { url, status: res.status } };
        } catch (err) {
          result = { ok: false, error: `Fetch failed: ${err instanceof Error ? err.message : 'network error'}` };
        }
        break;
      }

      case 'file_read': {
        try {
          const target = resolveWorkspacePath(String(args.path ?? ''));
          if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
            result = { ok: false, error: `File not found in workspace: ${args.path}` };
            break;
          }
          const content = fs.readFileSync(target, 'utf8');
          result = {
            ok: true,
            badge: 'REAL',
            data: {
              path: path.relative(workspaceRoot(), target),
              bytes: Buffer.byteLength(content, 'utf8'),
              content: content.slice(0, 100000),
            },
          };
        } catch (err) {
          result = { ok: false, error: err instanceof Error ? err.message : 'File read failed.' };
        }
        break;
      }

      case 'file_write': {
        try {
          const target = resolveWorkspacePath(String(args.path ?? ''));
          const content = String(args.content ?? '');
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, content, { encoding: 'utf8', flag: args.append ? 'a' : 'w' });
          const rel = path.relative(workspaceRoot(), target);
          result = {
            ok: true,
            badge: 'REAL',
            data: { path: rel, bytes: Buffer.byteLength(content, 'utf8'), appended: Boolean(args.append) },
          };
        } catch (err) {
          result = { ok: false, error: err instanceof Error ? err.message : 'File write failed.' };
        }
        break;
      }

      case 'file_list': {
        try {
          const target = resolveWorkspacePath(String(args.path ?? '.'));
          if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
            result = { ok: false, error: `Directory not found in workspace: ${args.path ?? '.'}` };
            break;
          }
          const entries = fs
            .readdirSync(target, { withFileTypes: true })
            .slice(0, 200)
            .map((e) => {
              const full = path.join(target, e.name);
              return {
                name: e.name,
                type: e.isDirectory() ? 'dir' : 'file',
                sizeBytes: e.isDirectory() ? null : fs.statSync(full).size,
              };
            });
          result = {
            ok: true,
            badge: 'REAL',
            data: { path: path.relative(workspaceRoot(), target) || '.', entries },
          };
        } catch (err) {
          result = { ok: false, error: err instanceof Error ? err.message : 'Directory listing failed.' };
        }
        break;
      }

      case 'shell_exec': {
        const command = String(args.command ?? '').trim();
        if (!command) {
          result = { ok: false, error: 'Shell command is required.' };
          break;
        }
        const timeoutMs = Math.max(1000, Math.min(30000, Number(args.timeoutMs) || 15000));
        const shell = process.platform === 'win32' ? process.env.ComSpec || 'cmd.exe' : '/bin/bash';
        try {
          const { stdout, stderr } = await execAsync(command, {
            cwd: workspaceRoot(),
            timeout: timeoutMs,
            maxBuffer: 1024 * 1024,
            shell,
          });
          result = {
            ok: true,
            badge: 'REAL',
            data: { command, exitCode: 0, stdout: stdout.slice(0, 12000), stderr: stderr.slice(0, 2000) },
          };
        } catch (err) {
          const e = err as { code?: number | string; stdout?: string; stderr?: string; message?: string; killed?: boolean };
          result = {
            ok: false,
            error: e.killed
              ? `Shell command timed out after ${timeoutMs}ms.`
              : `Shell command failed (exit ${e.code ?? 'unknown'}).`,
            data: {
              command,
              exitCode: typeof e.code === 'number' ? e.code : 1,
              stdout: (e.stdout ?? '').slice(0, 12000),
              stderr: (e.stderr ?? e.message ?? '').slice(0, 2000),
            },
          };
        }
        break;
      }

      case 'think': {
        const thought = String(args.thought ?? '').trim();
        result = { ok: true, badge: 'REAL', data: { thought, recorded: true } };
        break;
      }

      case 'morning_brief': {
        const city = String(args.city ?? '').trim() || defaultCity();
        const weatherRes: ToolResult = city
          ? await fetchWeather(city, 1)
          : { ok: false, error: 'No city set. Pass a city or set AURA_HOME_CITY in .env.local.' };
        const db = getDb();
        const taskData = listLiveTasks();
        const activeTasks = taskData.tasks.filter((t) => t.enabled);
        const notifData = listNotifications();
        const profileId = getSettings(userId).activeVoiceProfileId || 'default';
        const memories = listMemories(profileId).slice(0, 5);
        const kbDocs = db
          .prepare('SELECT COUNT(*) as c FROM kb_documents WHERE user_id = ?')
          .get(userId) as { c: number };
        const now = new Date();
        const timeZone = defaultTimezone();
        const timeText = now.toLocaleString(displayLocale(), { dateStyle: 'full', timeStyle: 'short', timeZone });

        const lines: string[] = [`# Daily Brief`, ``, `**${timeText}** (${timeZone})`, ``];
        lines.push(`## Weather — ${city || 'not configured'}`);
        if (weatherRes.ok) {
          const w = weatherRes.data as {
            location: { name: string; region?: string; country?: string };
            current: Record<string, unknown>;
            forecast: Array<Record<string, unknown>>;
          };
          const c = w.current;
          lines.push(
            `- Now: **${c.temperatureC}°C** (feels ${c.feelsLikeC}°C) — ${c.condition}; humidity ${c.humidityPct}%, wind ${c.windKph} kph`
          );
          const today = w.forecast[0];
          if (today) {
            lines.push(`- Today: ${today.minC}°C – ${today.maxC}°C — ${today.condition}, rain chance ${today.rainChancePct ?? 0}%`);
          }
        } else {
          lines.push(`- Weather unavailable: ${weatherRes.error}`);
        }
        lines.push(``, `## Reminders & Tasks (${activeTasks.length} active)`);
        if (activeTasks.length === 0) lines.push('- None scheduled.');
        else
          for (const t of activeTasks.slice(0, 8)) {
            lines.push(`- [${t.kind}] **${t.title}** (${t.schedule}, next: ${t.nextRunAt})`);
          }
        lines.push(``, `## Notifications (${notifData.unreadCount} unread)`);
        if (notifData.items.length === 0) lines.push('- No notifications.');
        else for (const n of notifData.items.slice(0, 5)) lines.push(`- ${n.read ? '' : '**[new]** '}${n.title}: ${n.body}`);
        lines.push(``, `## Memory Highlights (${memories.length})`);
        if (memories.length === 0) lines.push('- No saved memories yet.');
        else for (const m of memories) lines.push(`- [${m.category}] ${m.content}`);
        lines.push(``, `## Knowledge Base`, `- ${kbDocs.c} document(s) indexed.`);

        const markdown = lines.join('\n');
        result = {
          ok: true,
          badge: 'REAL',
          data: {
            markdown,
            city,
            weather: weatherRes.ok ? weatherRes.data : null,
            activeTasks: activeTasks.length,
            unreadNotifications: notifData.unreadCount,
            memories: memories.length,
            kbDocs: kbDocs.c,
          },
        };
        break;
      }

      case 'run_workflow': {
        const workflowRef = String(args.workflow ?? '').trim();
        if (!workflowRef) {
          result = { ok: false, error: 'Workflow name or ID is required.' };
          break;
        }
        const input =
          args.input && typeof args.input === 'object' && !Array.isArray(args.input)
            ? (args.input as Record<string, unknown>)
            : {};
        const { runWorkflowByNameOrId } = await import('./workflows');
        const out = await runWorkflowByNameOrId(userId, workflowRef, input);
        if (!out.run) {
          result = { ok: false, error: out.error || `Workflow "${workflowRef}" not found.` };
        } else {
          result = {
            ok: out.ok,
            badge: 'REAL',
            data: {
              runId: out.run.id,
              workflow: out.run.workflowName,
              status: out.run.status,
              output: out.run.output,
              durationMs: out.run.durationMs,
              steps: out.run.log.map((l) => ({ stepId: l.stepId, status: l.status, durationMs: l.durationMs })),
            },
            error: out.ok ? undefined : out.run.output,
          };
        }
        break;
      }

      case 'send_telegram': {
        const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
        const chatId = String(args.chatId ?? '').trim() || process.env.TELEGRAM_CHAT_ID?.trim();
        const text = String(args.text ?? '').trim();
        if (!token || !chatId) {
          result = { ok: false, error: 'Telegram not configured: set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.' };
          break;
        }
        if (!text) {
          result = { ok: false, error: 'Message text is required.' };
          break;
        }
        try {
          const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000) }),
            signal: AbortSignal.timeout(8000),
          });
          const json = (await res.json()) as { ok?: boolean; result?: { message_id?: number }; description?: string };
          result = json.ok
            ? { ok: true, badge: 'REAL', data: { messageId: json.result?.message_id, chatId } }
            : { ok: false, error: json.description || `Telegram HTTP ${res.status}` };
        } catch (err) {
          result = { ok: false, error: `Telegram send failed: ${err instanceof Error ? err.message : 'network error'}` };
        }
        break;
      }

      case 'arxiv_search': {
        result = await arxivSearch(String(args.query ?? ''), Number(args.maxResults) || 5);
        break;
      }

      case 'dataset_search': {
        result = await datasetSearch(String(args.query ?? ''), Number(args.maxResults) || 6);
        break;
      }

      case 'repo_scan': {
        result = repoScan(String(args.path ?? '.'));
        break;
      }

      case 'code_review': {
        result = codeReview({
          code: args.code === undefined ? undefined : String(args.code),
          path: args.path === undefined ? undefined : String(args.path),
          language: args.language === undefined ? undefined : String(args.language),
        });
        break;
      }

      case 'secret_scan': {
        result = secretScan(String(args.path ?? '.'));
        break;
      }

      case 'run_tests': {
        result = await runTests(String(args.command ?? 'npm test'));
        break;
      }

      case 'security_headers': {
        result = await securityHeaders(String(args.url ?? ''));
        break;
      }

      case 'tls_inspect': {
        result = await tlsInspect(String(args.target ?? ''), Math.max(1, Math.min(65535, Number(args.port) || 443)));
        break;
      }

      case 'dns_recon': {
        result = await dnsRecon(String(args.target ?? ''), args.recordTypes === undefined ? undefined : String(args.recordTypes));
        break;
      }

      case 'ip_intel': {
        result = await ipIntel(String(args.target ?? ''));
        break;
      }

      case 'port_scan': {
        result = await portScan(String(args.target ?? ''), args.ports === undefined ? undefined : String(args.ports));
        break;
      }

      case 'network_monitor': {
        result = await networkMonitor(
          String(args.target ?? ''),
          Number(args.port) || 443,
          Number(args.samples) || 4
        );
        break;
      }

      case 'ioc_extract': {
        result = iocExtract(String(args.text ?? ''));
        break;
      }

      case 'log_analyze': {
        result = logAnalyze(String(args.text ?? ''), Number(args.maxLines) || 2000);
        break;
      }

      case 'threat_model': {
        result = threatModel(String(args.description ?? ''), args.systemType === undefined ? undefined : String(args.systemType));
        break;
      }

      case 'pentest_plan': {
        result = pentestPlan(
          String(args.targetType ?? 'web'),
          args.target === undefined ? undefined : String(args.target),
          args.depth === undefined ? undefined : String(args.depth)
        );
        break;
      }

      case 'password_audit': {
        result = passwordAudit(String(args.password ?? ''));
        break;
      }

      case 'media_control': {
        const res = await mediaControl(String(args.action ?? 'status'), args.level as number | undefined);
        result = res.ok ? { ok: true, data: { message: res.message, ...(res.data ?? {}) } } : { ok: false, error: res.message };
        break;
      }

      case 'brightness_control': {
        const res = await brightnessControl(String(args.action ?? 'status'), args.level as number | undefined);
        result = res.ok ? { ok: true, data: { message: res.message, ...(res.data ?? {}) } } : { ok: false, error: res.message };
        break;
      }

      case 'clipboard': {
        const action = String(args.action ?? 'read').toLowerCase();
        if (action === 'write') {
          const res = await clipboardWrite(String(args.text ?? ''));
          result = res.ok ? { ok: true, data: { message: res.message } } : { ok: false, error: res.message };
        } else {
          const res = await clipboardRead();
          if (!res.ok) {
            result = { ok: false, error: res.message };
          } else {
            const raw = String(res.data?.text ?? '');
            const redacted = redactSensitiveOutput(raw);
            result = {
              ok: true,
              data: {
                text: redacted.sanitized,
                length: raw.length,
                redactedCount: redacted.redactedCount,
                message: res.message,
              },
            };
          }
        }
        break;
      }

      case 'screen_look': {
        const question = String(args.question ?? 'What is on this screen?');
        const shot = await takeScreenshot('look');
        if (!shot.ok || !shot.path) {
          result = { ok: false, error: shot.message };
          break;
        }
        try {
          const image = `data:image/png;base64,${fs.readFileSync(shot.path).toString('base64')}`;
          const vision = await analyzeImage({ image, question });
          if (vision.ok && vision.text) {
            result = {
              ok: true,
              data: { text: vision.text, provider: vision.provider, screenshotPath: shot.path },
            };
          } else {
            result = {
              ok: true,
              data: {
                screenshotPath: shot.path,
                note: `Screenshot captured at ${shot.path}, but no vision model answered: ${vision.error}`,
              },
            };
          }
        } catch (err) {
          result = {
            ok: true,
            data: {
              screenshotPath: shot.path,
              note: `Screenshot captured, but could not be analysed: ${err instanceof Error ? err.message : 'read error'}`,
            },
          };
        }
        break;
      }

      case 'desktop_action': {
        const action = String(args.action ?? 'status').toLowerCase();
        let res: { ok: boolean; message: string; data?: Record<string, unknown> };
        if (action === 'type') {
          res = await desktopType(String(args.text ?? ''));
        } else if (action === 'keys') {
          res = await desktopKeys(String(args.keys ?? ''));
        } else if (action === 'open_url') {
          res = await openUrl(String(args.url ?? ''));
        } else if (action === 'open_app') {
          res = await launchApp(String(args.app ?? ''));
        } else if (action === 'list_windows') {
          const listed = await listWindows();
          res = { ok: listed.ok, message: listed.message, data: { windows: listed.windows ?? [] } };
        } else if (action === 'focus_window') {
          res = await focusWindow(String(args.query ?? ''));
        } else if (action === 'lock') {
          res = await lockScreen();
        } else if (action === 'status') {
          const caps = getDesktopCapabilities(true);
          res = { ok: true, message: 'Desktop bridge capabilities reported.', data: { capabilities: caps } };
        } else {
          res = { ok: false, message: `Unknown desktop action: ${action}` };
        }
        result = res.ok
          ? { ok: true, data: { message: res.message, ...(res.data ?? {}) } }
          : { ok: false, error: res.message };
        break;
      }

      case 'os_app_launcher': {
        const action = String(args.action ?? 'open').toLowerCase();
        const app = String(args.app ?? '').trim();
        const folder = String(args.folder ?? '').trim();

        let res: { ok: boolean; message: string; data?: Record<string, unknown> };

        if (action === 'open') {
          if (!app) {
            res = { ok: false, message: 'App name is required for open action.' };
          } else {
            res = await launchApp(app);
          }
        } else if (action === 'close') {
          if (!app) {
            res = { ok: false, message: 'App name is required for close action.' };
          } else {
            try {
              const { spawn } = await import('node:child_process');
              const child = spawn('pkill', ['-f', app], { stdio: 'ignore' });
              child.unref();
              res = { ok: true, message: `Close signal sent to ${app}.` };
            } catch (err) {
              res = { ok: false, message: `Failed to close ${app}: ${err instanceof Error ? err.message : 'unknown error'}` };
            }
          }
        } else if (action === 'volume_up' || action === 'volume_down' || action === 'mute' || action === 'unmute') {
          try {
            const { spawn } = await import('node:child_process');
            let cmd: string;
            let args: string[] = [];
            if (action === 'mute') { cmd = 'pactl'; args = ['set-sink-mute', '@DEFAULT_SINK@', '1']; }
            else if (action === 'unmute') { cmd = 'pactl'; args = ['set-sink-mute', '@DEFAULT_SINK@', '0']; }
            else if (action === 'volume_up') { cmd = 'pactl'; args = ['set-sink-volume', '@DEFAULT_SINK@', '+5%']; }
            else { cmd = 'pactl'; args = ['set-sink-volume', '@DEFAULT_SINK@', '-5%']; }
            const child = spawn(cmd, args, { stdio: 'ignore' });
            child.unref();
            res = { ok: true, message: `${action.replace(/_/g, ' ')} executed.` };
          } catch (err) {
            res = { ok: false, message: `Volume action failed: ${err instanceof Error ? err.message : 'unknown error'}` };
          }
        } else if (action === 'screenshot') {
          const { takeScreenshot } = await import('./desktop');
          const shot = await takeScreenshot();
          res = {
            ok: shot.ok,
            message: shot.message,
            data: shot.data ? { screenshotPath: shot.path } : undefined,
          };
        } else if (action === 'open_folder') {
          const target = folder || app || '.';
          res = await openUrl(target);
          if (!res.ok) {
            res = await launchApp(target);
          }
        } else {
          res = { ok: false, message: `Unknown os_app_launcher action: ${action}` };
        }

        result = res.ok
          ? { ok: true, data: { action, ...(res.data ?? {}) } }
          : { ok: false, error: res.message };
        break;
      }

      /*=============================================================================
        SYSTEM / PROCESS / NETWORK CONTROL
      ============================================================================*/
      case 'ps_list': {
        result = await proTools.ps_list({});
        break;
      }

      case 'ps_kill': {
        result = await proTools.ps_kill({ pid: args.pid, signal: args.signal });
        break;
      }

      case 'ps_pause': {
        result = await proTools.ps_pause({ pid: args.pid });
        break;
      }

      case 'ps_resume': {
        result = await proTools.ps_resume({ pid: args.pid });
        break;
      }

      case 'net_ifconfig': {
        result = await proTools.net_ifconfig({});
        break;
      }

      case 'net_routes': {
        result = await proTools.net_routes({});
        break;
      }

      case 'net_connections': {
        result = await proTools.net_connections({});
        break;
      }

      case 'net_ping': {
        result = await proTools.net_ping({ target: String(args.target ?? '') });
        break;
      }

      case 'net_traceroute': {
        result = await proTools.net_traceroute({ target: String(args.target ?? '') });
        break;
      }

      case 'net_port_check': {
        result = await proTools.net_port_check({ target: String(args.target ?? ''), port: Number(args.port) });
        break;
      }

      case 'sys_info': {
        result = await proTools.sys_info({});
        break;
      }

      case 'sys_services': {
        result = await proTools.sys_services({});
        break;
      }

      case 'sys_disk': {
        result = await proTools.sys_disk({});
        break;
      }

      case 'sys_mounts': {
        result = await proTools.sys_mounts({});
        break;
      }

      case 'sys_dmesg': {
        result = await proTools.sys_dmesg({ lines: args.lines ? Number(args.lines) : undefined });
        break;
      }

      /*=============================================================================
        RESEARCHER / AI-ML / PROJECTS / CODING
      ============================================================================*/
      case 'huggingface_search': {
        result = await proTools.huggingface_search({
          query: String(args.query ?? ''),
          limit: args.limit ? Number(args.limit) : undefined,
        });
        break;
      }

      case 'training_calculator': {
        result = await proTools.training_calculator({ params: args.params ?? {} });
        break;
      }

      case 'code_review_advanced': {
        result = await proTools.code_review_advanced({
          code: String(args.code ?? ''),
          language: args.language === undefined ? undefined : String(args.language),
        });
        break;
      }

      /*=============================================================================
        CYBERSECURITY / PENETRATION TESTING / FORENSICS / ETHICAL HACKING
      ============================================================================*/
      case 'whois_lookup': {
        result = await proTools.whois_lookup({ target: String(args.target ?? '') });
        break;
      }

      case 'file_hash': {
        result = await proTools.file_hash({
          path: String(args.path ?? ''),
          algo: args.algo === undefined ? undefined : String(args.algo),
        });
        break;
      }

      case 'file_entropy': {
        result = await proTools.file_entropy({ path: String(args.path ?? '') });
        break;
      }

      case 'strings_extract': {
        result = await proTools.strings_extract({
          path: String(args.path ?? ''),
          minLength: args.minLength ? Number(args.minLength) : undefined,
        });
        break;
      }

      case 'log_analyze_advanced': {
        result = await proTools.log_analyze_advanced({
          path: String(args.path ?? ''),
          pattern: args.pattern === undefined ? undefined : String(args.pattern),
          lines: args.lines ? Number(args.lines) : undefined,
        });
        break;
      }

      case 'password_strength': {
        result = await proTools.password_strength({ password: String(args.password ?? '') });
        break;
      }

      case 'hash_identify': {
        result = await proTools.hash_identify({ hash: String(args.hash ?? '') });
        break;
      }

      /*=============================================================================
        MONITORING / OBSERVABILITY
      ============================================================================*/
      case 'sys_cpu': {
        result = await proTools.sys_cpu({});
        break;
      }

      case 'sys_mem': {
        result = await proTools.sys_mem({});
        break;
      }

      case 'sys_load': {
        result = await proTools.sys_load({});
        break;
      }

      case 'sys_uptime': {
        result = await proTools.sys_uptime({});
        break;
      }

      case 'net_bandwidth': {
        result = await proTools.net_bandwidth({
          interface: args.interface === undefined ? undefined : String(args.interface),
        });
        break;
      }

      /*=============================================================================
        MODEL LAB (prompt / model evaluations)
      ============================================================================*/
      case 'eval_list_suites': {
        const ml = await import('./model-lab');
        const suites = ml.listSuites(userId);
        const includeRuns = args.includeRuns !== false;
        const runs = includeRuns ? ml.listRuns(userId, undefined, 8) : [];
        result = {
          ok: true,
          data: {
            suites: suites.map((s) => ({
              id: s.id,
              name: s.name,
              description: s.description,
              caseCount: s.cases.length,
              updatedAt: s.updatedAt,
            })),
            runs: runs.map((r) => ({
              id: r.id,
              suiteName: r.suiteName,
              status: r.status,
              passedCalls: r.passedCalls,
              failedCalls: r.failedCalls,
              totalCalls: r.totalCalls,
              passRate: r.passedCalls + r.failedCalls > 0 ? r.passedCalls / (r.passedCalls + r.failedCalls) : 0,
              estimatedCostUsd: r.estimatedCostUsd,
              avgLatencyMs: r.avgLatencyMs,
              startedAt: r.startedAt,
            })),
          },
        };
        break;
      }

      case 'eval_run_suite': {
        const ml = await import('./model-lab');
        const suiteId = String(args.suiteId ?? '').trim();
        const suiteName = String(args.suiteName ?? '').trim();
        const suite = suiteId ? ml.getSuite(userId, suiteId) : suiteName ? ml.findSuiteByName(userId, suiteName) : null;
        if (!suite) {
          result = {
            ok: false,
            error: suiteId
              ? `Eval suite "${suiteId}" not found.`
              : suiteName
                ? `Eval suite named "${suiteName}" not found.`
                : 'Provide suiteId or suiteName. Use eval_list_suites to see available suites.',
          };
          break;
        }
        const rawTargets = Array.isArray(args.targets) ? args.targets : [];
        const targets = rawTargets.length
          ? rawTargets.map((t) => {
              const obj = (t ?? {}) as Record<string, unknown>;
              return {
                provider: String(obj.provider ?? ''),
                ...(obj.model ? { model: String(obj.model) } : {}),
                ...(obj.maxTokens !== undefined ? { maxTokens: Number(obj.maxTokens) } : {}),
                ...(obj.temperature !== undefined ? { temperature: Number(obj.temperature) } : {}),
              };
            })
          : Array.isArray(args.providers)
            ? (args.providers as unknown[]).map((p) => ({ provider: String(p) }))
            : [];
        const budgetUsd =
          args.budgetUsd === undefined || args.budgetUsd === null || String(args.budgetUsd) === ''
            ? undefined
            : Number(args.budgetUsd);
        const runRes = await ml.runEvalSuite(userId, { suiteId: suite.id, targets, budgetUsd });
        if (!runRes.ok) {
          result = { ok: false, error: runRes.error };
          break;
        }
        const run = runRes.run;
        result = {
          ok: true,
          badge: 'REAL',
          data: {
            runId: run.id,
            suiteId: run.suiteId,
            suiteName: run.suiteName,
            status: run.status,
            passedCalls: run.passedCalls,
            failedCalls: run.failedCalls,
            totalCalls: run.totalCalls,
            plannedCalls: run.plannedCalls,
            passRate: run.passedCalls + run.failedCalls > 0 ? run.passedCalls / (run.passedCalls + run.failedCalls) : 0,
            budgetUsd: run.budgetUsd,
            estimatedCostUsd: run.estimatedCostUsd,
            promptTokens: run.promptTokens,
            completionTokens: run.completionTokens,
            avgLatencyMs: run.avgLatencyMs,
            targets: run.targets,
            error: run.error,
          },
        };
        break;
      }

      case 'eval_compare_runs': {
        const ml = await import('./model-lab');
        const baselineId = String(args.baselineRunId ?? '').trim();
        const candidateId = String(args.candidateRunId ?? '').trim();
        if (!baselineId || !candidateId) {
          result = { ok: false, error: 'baselineRunId and candidateRunId are required.' };
          break;
        }
        const baseline = ml.getRun(userId, baselineId);
        const candidate = ml.getRun(userId, candidateId);
        if (!baseline) {
          result = { ok: false, error: `Baseline run "${baselineId}" not found.` };
          break;
        }
        if (!candidate) {
          result = { ok: false, error: `Candidate run "${candidateId}" not found.` };
          break;
        }
        const comparison = ml.compareEvalRuns(baseline, candidate);
        result = { ok: true, data: comparison };
        break;
      }

      default:
        result = { ok: false, error: `Unimplemented tool: ${toolName}` };
    }
  } catch (err) {
    result = { ok: false, error: err instanceof Error ? err.message : 'Tool execution error.' };
  }

  // Audit every tool call
  try {
    const db = getDb();
    db.prepare(
      'INSERT INTO tool_calls (id, session_id, message_id, tool, args_json, result_json, tier, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      crypto.randomUUID(),
      sessionId,
      null,
      toolName,
      JSON.stringify(args),
      JSON.stringify(result),
      descriptor.tier,
      Date.now() - started,
      new Date().toISOString()
    );
  } catch {
    // Non-fatal audit write failure
  }

  return result;
}
