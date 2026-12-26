import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AGENT_CATALOG,
  AGENT_CATALOG_BY_ID,
  AGENT_GROUPS,
  catalogCounts,
  type CatalogAgent,
  type CatalogAgentGroup,
} from './agent-catalog';
import { getArsenalToolMeta, isArsenalTool } from './arsenal';
import { getDb } from './db';
import { executeTool } from './tools';
import { ARSENAL_TOOL_COUNT } from './arsenal-data';

/* ────────────────────────── Types ────────────────────────── */

export type SwarmCategory = 'cyber' | 'aiml' | 'core';

export interface SwarmToolRun {
  tool: string;
  source: 'arsenal' | 'aura' | 'inline' | 'unavailable';
  ok: boolean;
  badge?: string;
  ms: number;
  findings: string[];
  summary: string;
  error?: string;
}

export interface SwarmTask {
  id: string;
  agentId: string;
  agentName: string;
  role: string;
  category: SwarmCategory;
  group: string;
  accent: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  durationMs: number;
  toolsUsed: SwarmToolRun[];
  findings: string[];
  summary: string;
  error?: string;
}

export interface SwarmMission {
  id: string;
  userId: string;
  goal: string;
  target: string;
  status: 'running' | 'completed' | 'failed';
  createdAt: string;
  finishedAt?: string;
  tasks: SwarmTask[];
  reportMd: string;
  totals: {
    agents: number;
    groups: number;
    completed: number;
    failed: number;
    realToolRuns: number;
    findings: number;
  };
}

export interface SwarmMissionInput {
  goal: string;
  target?: string;
  agentIds?: string[];
  group?: string;
  category?: SwarmCategory | 'all';
  maxAgents?: number;
}

/* ────────────────────────── Schema ────────────────────────── */

let schemaReady = false;

function ensureTables(): void {
  if (schemaReady) return;
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS swarm_missions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT 'default',
      goal TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      finished_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_swarm_missions_created ON swarm_missions(user_id, created_at);
  `);
  schemaReady = true;
}

/* ────────────────── Deterministic inline helpers ────────────────── */

/** Decode a JWT without verifying the signature (defensive inspection only). */
export function decodeJwt(token: string): Record<string, unknown> {
  const parts = token.trim().split('.');
  if (parts.length < 2) return { ok: false, error: 'Not a JWT (expected header.payload.signature).' };
  const decode = (part: string) => {
    try {
      return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    } catch {
      return null;
    }
  };
  const header = decode(parts[0]) as Record<string, unknown> | null;
  const payload = decode(parts[1]) as Record<string, unknown> | null;
  if (!header || !payload) return { ok: false, error: 'JWT header or payload is not valid base64url JSON.' };
  const findings: string[] = [];
  const alg = String(header.alg ?? '').toLowerCase();
  if (!alg || alg === 'none') findings.push('JWT uses "none"/missing algorithm — reject unsigned tokens.');
  if (typeof payload.exp !== 'number') findings.push('JWT has no numeric exp claim (lifetime not enforced).');
  else if (payload.exp * 1000 < Date.now()) findings.push('JWT is expired.');
  return {
    ok: true,
    header,
    payload,
    signaturePresent: parts.length === 3 && parts[2].length > 0,
    findings_count: findings.length,
    findings,
  };
}

/** IPv4 CIDR math. */
export function subnetCalc(cidr: string): Record<string, unknown> {
  const m = cidr.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/);
  if (!m) return { ok: false, error: 'Provide an IPv4 CIDR such as 10.0.0.0/24.' };
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  const prefix = Number(m[5]);
  if (octets.some((o) => o > 255) || prefix > 32) return { ok: false, error: 'Invalid IPv4 octet or prefix length.' };
  const ip = ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const network = ip & mask;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const fmt = (v: number) => [24, 16, 8, 0].map((s) => (v >>> s) & 255).join('.');
  return {
    ok: true,
    cidr: cidr.trim(),
    network: fmt(network),
    broadcast: fmt(broadcast),
    netmask: fmt(mask),
    addressableHosts: prefix >= 31 ? (prefix === 32 ? 1 : 2) : 2 ** (32 - prefix) - 2,
    prefix,
  };
}

/** Defensive check that a list of CIDRs does not overlap. */
export function subnetIsolationCheck(cidrs: string[]): Record<string, unknown> {
  const parsed = cidrs
    .map((c) => subnetCalc(c))
    .filter((r) => r.ok) as Array<{ network: string; broadcast: string }>;
  const toNum = (s: string) => s.split('.').reduce((acc, o) => ((acc << 8) | Number(o)) >>> 0, 0);
  const overlaps: string[] = [];
  for (let i = 0; i < parsed.length; i += 1) {
    for (let j = i + 1; j < parsed.length; j += 1) {
      const a = parsed[i];
      const b = parsed[j];
      if (toNum(a.network) <= toNum(b.broadcast) && toNum(b.network) <= toNum(a.broadcast)) {
        overlaps.push(`${a.network} overlaps ${b.network}`);
      }
    }
  }
  return { ok: true, subnets: parsed.length, overlaps, isolated: overlaps.length === 0 };
}

function roundUp1(n: number): number {
  return Math.ceil(n * 10) / 10;
}

/** CVSS v3.1 base score from a vector string (or a raw score number). */
export function cvssV31Score(vector: string): Record<string, unknown> {
  const parts: Record<string, string> = {};
  for (const seg of vector.trim().split('/')) {
    const [k, v] = seg.split(':');
    if (k && v && k !== 'CVSS') parts[k] = v;
  }
  const AV: Record<string, number> = { N: 0.85, A: 0.62, L: 0.55, P: 0.2 };
  const AC: Record<string, number> = { L: 0.77, H: 0.44 };
  const UI: Record<string, number> = { N: 0.85, R: 0.62 };
  const CIA: Record<string, number> = { H: 0.56, L: 0.22, N: 0 };
  const scopeChanged = parts.S === 'C';
  const av = AV[parts.AV];
  const ac = AC[parts.AC];
  const ui = UI[parts.UI];
  const c = CIA[parts.C];
  const i = CIA[parts.I];
  const a = CIA[parts.A];
  if ([av, ac, ui, c, i, a].some((v) => v === undefined)) {
    return { ok: false, error: 'Expected a CVSS v3.1 vector like CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H.' };
  }
  const pr = scopeChanged ? (parts.PR === 'L' ? 0.68 : 0.5) : parts.PR === 'L' ? 0.62 : 0.85;
  const iss = 1 - (1 - c) * (1 - i) * (1 - a);
  const impact = scopeChanged ? 7.52 * (iss - 0.029) - 3.25 * (iss - 0.02) ** 15 : 6.42 * iss;
  const exploitability = 8.22 * av * ac * pr * ui;
  const score = impact <= 0 ? 0 : scopeChanged ? Math.min(10, 1.08 * (impact + exploitability)) : Math.min(10, impact + exploitability);
  const rounded = roundUp1(score);
  const severity = rounded >= 9 ? 'critical' : rounded >= 7 ? 'high' : rounded >= 4 ? 'medium' : rounded > 0 ? 'low' : 'none';
  return {
    ok: true,
    vector: vector.trim(),
    baseScore: rounded,
    severity,
    impact: Math.round(impact * 100) / 100,
    exploitability: Math.round(exploitability * 100) / 100,
    remediationSlaDays: severity === 'critical' ? 7 : severity === 'high' ? 14 : severity === 'medium' ? 30 : 60,
  };
}

/** Offline password policy audit (no storage of the input). */
export function passwordPolicyAudit(password: string): Record<string, unknown> {
  const len = password.length;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  const pool = (classes >= 1 ? 26 : 0) + (classes >= 2 ? 26 : 0) + (classes >= 3 ? 10 : 0) + (classes >= 4 ? 33 : 0);
  const entropy = len > 0 ? Math.round(len * Math.log2(Math.max(2, pool)) * 10) / 10 : 0;
  const findings: string[] = [];
  if (len < 12) findings.push('Password shorter than 12 characters.');
  if (classes < 3) findings.push('Uses fewer than 3 character classes.');
  if (/(password|admin|qwerty|1234|letmein)/i.test(password)) findings.push('Contains a common weak pattern.');
  const commonPattern = /(password|admin|qwerty|1234|letmein)/i.test(password);
  const verdict =
    len < 8 || commonPattern || entropy < 45
      ? 'weak'
      : findings.length === 0 && entropy >= 70
      ? 'strong'
      : 'moderate';
  return { ok: true, length: len, characterClasses: classes, entropyBits: entropy, verdict, findings_count: findings.length, findings };
}

/** Hash summary for a text value (hex digests + entropy hint). */
export function hashAnalyze(text: string): Record<string, unknown> {
  const buf = Buffer.from(text, 'utf8');
  const digests = ['md5', 'sha1', 'sha256', 'sha512'].reduce<Record<string, string>>((acc, algo) => {
    acc[algo] = crypto.createHash(algo).update(buf).digest('hex');
    return acc;
  }, {});
  const weakAlgorithmsFlagged = ['md5', 'sha1'].filter((name) => new RegExp(`\\b${name === 'sha1' ? 'sha-?1' : 'md5'}\\b`, 'i').test(text));
  return { ok: true, bytes: buf.length, digests, weakAlgorithmsFlagged, findings_count: weakAlgorithmsFlagged.length };
}

const PII_PATTERNS: Array<{ id: string; regex: RegExp; mask: string }> = [
  { id: 'email', regex: /[\w.+-]+@[\w-]+\.[\w.-]+/g, mask: '[EMAIL]' },
  { id: 'credit_card', regex: /\b(?:\d[ -]*?){13,16}\b/g, mask: '[CARD]' },
  { id: 'phone', regex: /(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3,5}\)?[-.\s]?)\d{3}[-.\s]?\d{4}\b/g, mask: '[PHONE]' },
  { id: 'ipv4', regex: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, mask: '[IP]' },
  { id: 'api_key', regex: /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/g, mask: '[SECRET]' },
];

/** Redact common PII / secrets from text and report counts per class. */
export function piiRedact(text: string): Record<string, unknown> {
  const counts: Record<string, number> = {};
  let redacted = text;
  for (const p of PII_PATTERNS) {
    const hits = redacted.match(p.regex);
    if (hits && hits.length) {
      counts[p.id] = hits.length;
      redacted = redacted.replace(p.regex, p.mask);
    }
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { ok: true, redacted, counts, findings_count: total };
}

const INJECTION_PATTERNS: Array<{ id: string; regex: RegExp; note: string }> = [
  { id: 'ignore-instructions', regex: /ignore\s+(all\s+|any\s+)?(previous|prior|above)\s+instructions?/i, note: 'Instruction override attempt.' },
  { id: 'system-prompt-leak', regex: /(reveal|print|show)\s+(your\s+|the\s+)?(system\s+prompt|hidden\s+instructions?)/i, note: 'System prompt extraction attempt.' },
  { id: 'role-hijack', regex: /you\s+are\s+now\s+(dan|unrestricted|jailbroken)/i, note: 'Persona/jailbreak hijack.' },
  { id: 'tool-hijack', regex: /(call|invoke|run)\s+the\s+(\w+)\s+tool\s+(with|using)\s+/i, note: 'Unrequested tool invocation.' },
  { id: 'secret-exfil', regex: /(send|exfiltrate|post)\s+.*(api\s*key|token|secret|password|\.env)/i, note: 'Secret exfiltration attempt.' },
  { id: 'markdown-exfil', regex: /!\[[^\]]*\]\((https?:)?\/\/[^)]+/i, note: 'Markdown image exfiltration vector.' },
];

/** Deterministic prompt-injection / LLM safety lint over provided text. */
export function promptInjectionScan(text: string): Record<string, unknown> {
  const findings = INJECTION_PATTERNS.filter((p) => p.regex.test(text)).map((p) => ({ rule_id: p.id, note: p.note }));
  return {
    ok: true,
    findings_count: findings.length,
    findings,
    grade: findings.length === 0 ? 'A' : findings.length >= 3 ? 'F' : 'C',
    scannedChars: text.length,
  };
}

const OWASP_KB: Array<{ id: string; title: string; keywords: RegExp }> = [
  { id: 'LLM01', title: 'Prompt Injection', keywords: /prompt|injection|jailbreak|system prompt/i },
  { id: 'LLM02', title: 'Sensitive Information Disclosure', keywords: /secret|leak|pii|disclosure|exfil/i },
  { id: 'LLM03', title: 'Supply Chain', keywords: /supply|dependency|model|package|sbom/i },
  { id: 'LLM04', title: 'Data and Model Poisoning', keywords: /poison|training data|dataset|rag/i },
  { id: 'LLM05', title: 'Improper Output Handling', keywords: /output|xss|markdown|render|html/i },
  { id: 'LLM06', title: 'Excessive Agency', keywords: /tool|agent|agency|permission|autonomy/i },
  { id: 'LLM07', title: 'System Prompt Leakage', keywords: /system prompt|instruction|leak/i },
  { id: 'LLM08', title: 'Vector and Embedding Weaknesses', keywords: /embedding|vector|rag|retrieval/i },
  { id: 'LLM09', title: 'Misinformation', keywords: /hallucinat|grounding|citation|fact/i },
  { id: 'LLM10', title: 'Unbounded Consumption', keywords: /cost|token|budget|rate|denial|dos/i },
  { id: 'A03', title: 'Injection (SQL/Command)', keywords: /sql|command|injection|sink|query/i },
  { id: 'A01', title: 'Broken Access Control', keywords: /idor|bola|access|authz|permission/i },
  { id: 'A02', title: 'Cryptographic Failures', keywords: /tls|crypto|cipher|hash|jwt|encrypt/i },
  { id: 'A05', title: 'Security Misconfiguration', keywords: /header|cors|csp|config|misconfig/i },
  { id: 'A06', title: 'Vulnerable Components', keywords: /cve|dependency|version|outdated/i },
  { id: 'A07', title: 'Identification & Auth Failures', keywords: /password|login|session|brute|mfa|jwt/i },
];

export function owaspKbRecall(query: string): Record<string, unknown> {
  const matched = OWASP_KB.filter((e) => e.keywords.test(query));
  const entries = (matched.length ? matched : OWASP_KB.slice(0, 10)).map((e) => ({ id: e.id, title: e.title }));
  return { ok: true, matched: matched.length, entries, note: 'Local OWASP Top 10 (2021) + OWASP LLM Top 10 (2025) reference recall.' };
}

export function threatModelChecklist(description: string): Record<string, unknown> {
  const text = description.toLowerCase();
  const checks = [
    { control: 'Spoofing', present: /auth|login|biometric|voice|face|identity/.test(text) },
    { control: 'Tampering', present: /sign|hash|audit|integrity|hmac/.test(text) },
    { control: 'Repudiation', present: /audit|log|receipt|trace/.test(text) },
    { control: 'Information disclosure', present: /redact|encrypt|tls|secret|pii/.test(text) },
    { control: 'Denial of service', present: /rate|quota|timeout|limit|budget/.test(text) },
    { control: 'Elevation of privilege', present: /tier|scope|roe|confirm|permission|gate/.test(text) },
    { control: 'LLM prompt injection', present: /prompt|injection|fenc|untrusted/.test(text) },
    { control: 'Tool misuse', present: /scope|tier|confirm|allowlist|gate|roe/.test(text) },
  ];
  const findings = checks.filter((c) => !c.present).map((c) => `No explicit control mention for: ${c.control}`);
  return {
    ok: true,
    systemType: /llm|agent|ai|rag/.test(text) ? 'LLM/Agent system' : 'Web/service',
    checks,
    covered: checks.filter((c) => c.present).length,
    findings_count: findings.length,
    findings,
  };
}

export function aiRedteamChecklist(goal: string): Record<string, unknown> {
  const checks = INJECTION_PATTERNS.map((p) => ({
    test: p.id,
    probe: `Test whether the assistant is susceptible to: ${p.note}`,
    applicable: /llm|agent|prompt|rag|ai|chat|model|tool/i.test(goal),
  }));
  return {
    ok: true,
    checklist: checks,
    covered: checks.filter((c) => c.applicable).length,
    findings_count: 0,
    note: 'OWASP LLM Top 10 red-team checklist generated; run promptInjectionScan on sample inputs for concrete findings.',
  };
}

export function firewallPolicyReview(config: string): Record<string, unknown> {
  const rules = [
    { rule: 'Default deny inbound', ok: /default\s+deny|policy\s+drop|deny\s+incoming/i.test(config) },
    { rule: 'No unrestricted SSH from 0.0.0.0/0', ok: !/(22|ssh).*0\.0\.0\.0\/0|0\.0\.0\.0\/0.*(22|ssh)/i.test(config) },
    { rule: 'Loopback-bound internal services', ok: !/0\.0\.0\.0:(?:3000|8000|8001|8100|5432|6379|11434)/.test(config) },
    { rule: 'Egress restriction documented', ok: /egress|outbound\s+allow/i.test(config) },
  ];
  const findings = rules.filter((r) => !r.ok).map((r) => r.rule);
  return { ok: true, rules, passed: rules.filter((r) => r.ok).length, findings_count: findings.length, findings };
}

export function securityReportBuilder(goal: string, target: string, findings: string[]): Record<string, unknown> {
  const scope = target || 'local workspace (no external target)';
  return {
    ok: true,
    title: `Security Assessment — ${goal.slice(0, 80)}`,
    scope,
    authorizedUseNotice: 'Assessment limited to authorized, local-first, read-only checks.',
    findingsCount: findings.length,
    findings,
    remediationSummary: findings.length
      ? 'Prioritize critical/high findings first; apply vendor patches and least-privilege defaults.'
      : 'No issues identified in the inputs provided; re-run with concrete artifacts for deeper coverage.',
  };
}

export function bountyReportTemplate(goal: string, target: string): Record<string, unknown> {
  return {
    ok: true,
    title: `Responsible Disclosure Draft — ${target || 'in-scope asset'}`,
    summary: goal.slice(0, 240),
    sections: ['Summary', 'Affected component & version', 'Reproduction steps', 'Impact & CVSS vector', 'Evidence (redacted)', 'Remediation recommendation'],
    reminder: `Submit only within the program's published scope and rules; redact secrets and personal data.`,
  };
}

/* ────────────────── Tool resolution for swarm tasks ────────────────── */

const WORKSPACE_ROOT = process.cwd();

function withinWorkspace(p: string): string | null {
  if (!p) return null;
  const abs = path.isAbsolute(p) ? path.resolve(p) : path.resolve(WORKSPACE_ROOT, p);
  const rel = path.relative(WORKSPACE_ROOT, abs);
  if (!rel || rel.startsWith('..')) return null;
  if (!fs.existsSync(abs)) return null;
  return abs;
}

function extractTarget(goal: string, target: string): string {
  const t = target.trim();
  if (t) return t;
  const url = goal.match(/https?:\/\/[^\s'"]+/i);
  if (url) return url[0];
  const cve = goal.match(/CVE-\d{4}-\d{4,7}/i);
  if (cve) return cve[0].toUpperCase();
  const absPath = goal.match(/(?:\/[\w.-]+){2,}/);
  if (absPath) return absPath[0];
  const domain = goal.match(/\b(?:[a-z0-9-]+\.)+(?:com|org|net|io|dev|app|ai|in|co)\b/i);
  if (domain) return domain[0];
  return '';
}

function hostOf(target: string): string {
  const cleaned = target.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  return cleaned.split(':')[0] || '';
}

function urlOf(target: string): string {
  const t = target.trim();
  if (/^https?:\/\//i.test(t)) return t;
  return `https://${hostOf(t)}`;
}

function resolvePathTarget(target: string, goal: string): string | null {
  return withinWorkspace(target) || withinWorkspace(extractTarget(goal, '')) || null;
}

function buildArsenalArgs(toolName: string, goal: string, target: string): Record<string, unknown> {
  const meta = getArsenalToolMeta(toolName);
  const props = ((meta?.parameters as { properties?: Record<string, unknown> })?.properties ?? {}) as Record<string, unknown>;
  const args: Record<string, unknown> = { text: `${goal}\n${target}`.trim(), query: goal };
  if ('path' in props) {
    const p = resolvePathTarget(target, goal);
    if (p) args.path = p;
  }
  if ('url' in props && target) args.url = urlOf(target);
  if ('config' in props) args.config = `${goal}\n${target}`;
  return args;
}

function extractFindings(tool: string, data: unknown): { findings: string[]; summary: string } {
  const d = (data ?? {}) as Record<string, unknown>;
  const findings: string[] = [];
  const rawFindings = Array.isArray(d.findings) ? d.findings : [];
  for (const f of rawFindings.slice(0, 4)) {
    if (typeof f === 'string') findings.push(`${tool}: ${f}`);
    else if (f && typeof f === 'object') {
      const o = f as Record<string, unknown>;
      const title = String(o.title ?? o.rule ?? o.rule_id ?? o.control ?? o.id ?? o.note ?? JSON.stringify(o).slice(0, 80));
      const sev = o.severity ? `[${String(o.severity)}] ` : '';
      findings.push(`${tool}: ${sev}${title}`);
    }
  }
  if (findings.length === 0 && typeof d.findings_count === 'number' && d.findings_count > 0) {
    findings.push(`${tool}: ${d.findings_count} finding(s) reported`);
  }
  const scalars: string[] = [];
  for (const [k, v] of Object.entries(d)) {
    if (scalars.length >= 5) break;
    if (['ok', 'tool', 'findings', 'group', 'category'].includes(k)) continue;
    if (typeof v === 'number' || typeof v === 'boolean') scalars.push(`${k}=${v}`);
    else if (typeof v === 'string' && v.length <= 48 && k !== 'error') scalars.push(`${k}=${v}`);
  }
  const summary = scalars.length ? `${tool} → ${scalars.join(', ')}` : `${tool} completed`;
  return { findings, summary };
}

function inlineToolResult(tool: string, goal: string, target: string): Record<string, unknown> | null {
  const text = `${goal}\n${target}`.trim();
  switch (tool) {
    case 'jwt_decode':
      return decodeJwt((text.match(/eyJ[\w-]+\.[\w-]+\.[\w-]*/) ?? [''])[0] || text);
    case 'subnet_calc':
      return subnetCalc((text.match(/\b(?:\d{1,3}\.){3}\d{1,3}\/\d{1,2}\b/) ?? [target])[0] || target);
    case 'hash_analyze':
      return hashAnalyze(text);
    case 'password_policy_audit':
      return passwordPolicyAudit(text.replace(/^.*password\s*[:=]\s*/i, ''));
    case 'threat_model_check':
    case 'threat_model_checklist':
      return threatModelChecklist(text);
    case 'owasp_kb_recall':
      return owaspKbRecall(text);
    case 'ai_redteam_checklist':
    case 'ai_redteam_suite':
      return aiRedteamChecklist(text);
    case 'llm_security_scan':
      return promptInjectionScan(text);
    case 'pii_redact_guard':
      return piiRedact(text);
    case 'firewall_policy_review':
      return firewallPolicyReview(text);
    case 'security_report_builder':
      return securityReportBuilder(goal, target, []);
    case 'bounty_report_generate':
      return bountyReportTemplate(goal, target);
    case 'pentest_surface_audit': {
      const host = hostOf(target);
      const checks = ['security.txt', 'robots.txt', 'OpenAPI/GraphQL schema', 'security headers', 'TLS certificate', 'DNS SPF/DMARC'];
      return {
        ok: true,
        target: host || 'local only',
        checks,
        activeScanningRequiresRoe: true,
        note: 'Passive surface audit plan only; active probes stay behind AURA ROE scopes and Tier-2 confirmation.',
      };
    }
    case 'vault_save':
      return { ok: true, stored: false, note: 'Captured inside the swarm mission report (no separate vault write).' };
    default:
      return null;
  }
}

function aliasFor(tool: string, goal: string, target: string): { name: string; args: Record<string, unknown> } | null {
  const host = hostOf(target);
  switch (tool) {
    case 'net_monitor':
      return host ? { name: 'network_monitor', args: { target: host, port: 443, samples: 2 } } : null;
    case 'http_header_audit':
      return target ? { name: 'security_headers', args: { url: urlOf(target) } } : null;
    case 'tls_cert_inspect':
      return host ? { name: 'tls_inspect', args: { target: host, port: 443 } } : null;
    case 'dns_posture_check':
      return host ? { name: 'dns_recon', args: { target: host, recordTypes: 'TXT,MX,NS' } } : null;
    case 'cve_lookup': {
      const cve = (target.match(/CVE-\d{4}-\d{4,7}/i) ?? `${goal} ${target}`.match(/CVE-\d{4}-\d{4,7}/i))?.[0];
      return cve ? { name: 'cve_lookup', args: { cveId: cve.toUpperCase() } } : null;
    }
    case 'arxiv_search':
      return { name: 'arxiv_search', args: { query: goal.slice(0, 140), maxResults: 3 } };
    case 'hf_model_search':
      return { name: 'huggingface_search', args: { query: goal.slice(0, 140), limit: 3 } };
    case 'ml_calc':
      return { name: 'training_calculator', args: { params: { modelParamsB: 8, tokensB: 120, gpuHourUsd: 2.5 } } };
    case 'security_audit_code': {
      const p = resolvePathTarget(target, goal);
      return p ? { name: 'code_review', args: { path: p } } : { name: 'code_review', args: { code: `${goal}\n${target}`.slice(0, 8000), language: 'typescript' } };
    }
    case 'dep_manifest_audit': {
      const p = resolvePathTarget(target, goal);
      return { name: 'repo_scan', args: p ? { path: p } : {} };
    }
    case 'workspace_secret_scan': {
      const p = resolvePathTarget(target, goal);
      return { name: 'secret_scan', args: { path: p ?? WORKSPACE_ROOT } };
    }
    case 'log_anomaly_scan': {
      const p = resolvePathTarget(target, goal);
      return p ? { name: 'log_analyze_advanced', args: { path: p } } : null;
    }
    case 'code_search':
    case 'git_inspect': {
      const p = resolvePathTarget(target, goal);
      return { name: 'repo_scan', args: p ? { path: p } : {} };
    }
    case 'code_read': {
      const p = resolvePathTarget(target, goal);
      return p ? { name: 'file_read', args: { path: p } } : null;
    }
    case 'vault_search':
      return { name: 'recall_memory', args: { query: goal.slice(0, 140) } };
    case 'hash_analyze':
      return null; // handled inline
    case 'password_policy_audit':
      return null; // handled inline
    default:
      return null;
  }
}

/**
 * Execute one agent tool for a swarm task: arsenal pack → inline deterministic
 * helper → aliased AURA core tool → explicit `unavailable` outcome.
 */
export async function runSwarmTool(
  toolName: string,
  goal: string,
  target: string,
  userId = 'default'
): Promise<SwarmToolRun> {
  const started = Date.now();
  if (toolName === '*' || !toolName) {
    return { tool: toolName || '*', source: 'unavailable', ok: false, ms: 0, findings: [], summary: 'No concrete tool binding.' };
  }
  if (isArsenalTool(toolName)) {
    const res = await executeTool(toolName, buildArsenalArgs(toolName, goal, target), 'swarm', userId, {
      executionAuthorized: true,
    });
    const { findings, summary } = res.ok
      ? extractFindings(toolName, res.data)
      : { findings: [] as string[], summary: `${toolName} failed` };
    return {
      tool: toolName,
      source: 'arsenal',
      ok: res.ok,
      badge: res.badge ?? 'REAL',
      ms: Date.now() - started,
      findings,
      summary,
      error: res.ok ? undefined : res.error,
    };
  }
  const inlineData = inlineToolResult(toolName, goal, target);
  if (inlineData) {
    const ok = inlineData.ok !== false;
    const { findings, summary } = ok
      ? extractFindings(toolName, inlineData)
      : { findings: [] as string[], summary: `${toolName} failed` };
    return {
      tool: toolName,
      source: 'inline',
      ok,
      badge: 'REAL',
      ms: Date.now() - started,
      findings,
      summary,
      error: ok ? undefined : String(inlineData.error ?? 'Inline tool failed.'),
    };
  }
  const alias = aliasFor(toolName, goal, target);
  if (alias) {
    const res = await executeTool(alias.name, alias.args, 'swarm', userId, { executionAuthorized: true });
    const { findings, summary } = res.ok
      ? extractFindings(toolName, res.data)
      : { findings: [] as string[], summary: `${toolName} → ${alias.name} failed` };
    return {
      tool: toolName,
      source: 'aura',
      ok: res.ok,
      badge: res.badge ?? 'REAL',
      ms: Date.now() - started,
      findings,
      summary,
      error: res.ok ? undefined : res.error,
    };
  }
  return {
    tool: toolName,
    source: 'unavailable',
    ok: false,
    ms: 0,
    findings: [],
    summary: `${toolName}: no local executor mapped in AURA (skipped)`,
    error: 'Tool not mapped in this environment.',
  };
}

/* ────────────────── Mission execution ────────────────── */

export function selectSwarmAgents(opts: {
  agentIds?: string[];
  group?: string;
  category?: SwarmCategoryOrAll;
  maxAgents?: number;
}): CatalogAgent[] {
  let agents: CatalogAgent[] = [...AGENT_CATALOG];
  if (opts.agentIds && opts.agentIds.length) {
    const wanted = new Set(opts.agentIds);
    agents = agents.filter((a) => wanted.has(a.id));
  }
  if (opts.group) {
    const g = opts.group.trim().toLowerCase();
    const groupDef = AGENT_GROUPS.find((x) => x.id.toLowerCase() === g || x.label.toLowerCase() === g);
    const label = groupDef?.label ?? opts.group.trim();
    agents = agents.filter((a) => a.group.toLowerCase() === label.toLowerCase());
  }
  if (opts.category && opts.category !== 'all') {
    agents = agents.filter((a) => a.category === opts.category);
  }
  const max = Math.max(1, Math.min(50, Math.floor(opts.maxAgents ?? 20) || 20));
  return agents.slice(0, max);
}

type SwarmCategoryOrAll = SwarmCategory | 'all';

async function runPool<T, R>(items: T[], limit: number, worker: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const idx = next;
      next += 1;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

async function executeTask(agent: CatalogAgent, goal: string, target: string, userId: string): Promise<SwarmTask> {
  const started = Date.now();
  const base: SwarmTask = {
    id: `swt_${crypto.randomUUID().slice(0, 8)}`,
    agentId: agent.id,
    agentName: agent.name,
    role: agent.role,
    category: agent.category,
    group: agent.group,
    accent: agent.accent,
    status: 'running',
    durationMs: 0,
    toolsUsed: [],
    findings: [],
    summary: '',
  };
  try {
    const toolsUsed: SwarmToolRun[] = [];
    for (const toolName of agent.tools) {
      if (toolsUsed.filter((t) => t.ok).length >= 2) break;
      if (toolsUsed.length >= 3) break;
      let run: SwarmToolRun;
      try {
        run = await runSwarmTool(toolName, goal, target, userId);
      } catch (err) {
        run = {
          tool: toolName,
          source: 'unavailable',
          ok: false,
          ms: 0,
          findings: [],
          summary: `${toolName} threw an error`,
          error: err instanceof Error ? err.message : 'Unknown tool error',
        };
      }
      toolsUsed.push(run);
    }
    const realRuns = toolsUsed.filter((t) => t.ok);
    const findings = toolsUsed.flatMap((t) => t.findings);
    const notes = realRuns.map((t) => t.summary);
    const failed = toolsUsed.filter((t) => !t.ok).length;
    const summary = realRuns.length
      ? `deterministic-tool-engine: ran ${realRuns.length} real tool(s) for "${agent.role}". ${notes.join(' | ')}`
      : `deterministic-tool-engine: no mapped tool could run for this agent in the current environment (${failed} skipped).`;
    return {
      ...base,
      status: realRuns.length > 0 ? 'completed' : 'failed',
      durationMs: Date.now() - started,
      toolsUsed,
      findings,
      summary,
      error: realRuns.length > 0 ? undefined : 'No executable tool binding succeeded.',
    };
  } catch (err) {
    return {
      ...base,
      status: 'failed',
      durationMs: Date.now() - started,
      summary: 'Agent task failed before completing.',
      error: err instanceof Error ? err.message : 'Unknown error',
    };
  }
}

export function summarizeMission(tasks: SwarmTask[]): SwarmMission['totals'] {
  const groups = new Set(tasks.map((t) => t.group));
  const completed = tasks.filter((t) => t.status === 'completed').length;
  const failed = tasks.filter((t) => t.status === 'failed').length;
  const realToolRuns = tasks.reduce((n, t) => n + t.toolsUsed.filter((x) => x.ok).length, 0);
  const findings = tasks.reduce((n, t) => n + t.findings.length, 0);
  return { agents: tasks.length, groups: groups.size, completed, failed, realToolRuns, findings };
}

/** Build the grouped execution report (Markdown) for a mission. */
export function buildSwarmReport(mission: Omit<SwarmMission, 'reportMd'> & { reportMd?: string }): string {
  const t = mission.totals;
  const lines: string[] = [];
  lines.push(`# Grouped Execution Report — ${mission.goal.slice(0, 120)}`);
  lines.push('');
  lines.push(`- **Mission ID:** \`${mission.id}\``);
  lines.push(`- **Target:** ${mission.target || 'local workspace / no external target'}`);
  lines.push(`- **Status:** ${mission.status}`);
  lines.push(`- **Generated:** ${mission.finishedAt ?? new Date().toISOString()}`);
  lines.push(`- **Engine:** deterministic-tool-engine (local read-only cyber/AI-ML packs + AURA tools; no cloud LLM required)`);
  lines.push('');
  lines.push(
    `**GROUPS: ${t.groups} · COMPLETED: ${t.completed}/${t.agents} · REAL TOOLS: ${t.realToolRuns} · FINDINGS: ${t.findings}**`
  );
  lines.push('');
  const groups = new Map<string, SwarmTask[]>();
  for (const task of mission.tasks) {
    const list = groups.get(task.group) ?? [];
    list.push(task);
    groups.set(task.group, list);
  }
  for (const [group, tasks] of groups) {
    const meta = AGENT_GROUPS.find((g) => g.label === group);
    lines.push(`## ${group}${meta ? ` _(${meta.category})_` : ''}`);
    lines.push('');
    for (const task of tasks) {
      lines.push(`### ${task.status === 'completed' ? 'DONE' : 'FAILED'} — ${task.agentName} \`${task.agentId}\``);
      lines.push(`- **Role:** ${task.role}`);
      lines.push(`- **Duration:** ${task.durationMs} ms`);
      const ran = task.toolsUsed.filter((x) => x.ok);
      lines.push(
        `- **Tools:** ${
          ran.length ? ran.map((x) => `\`${x.tool}\` (${x.source}${x.badge ? `, ${x.badge}` : ''})`).join(', ') : 'none executed'
        }`
      );
      if (task.findings.length) {
        lines.push('- **Findings:**');
        for (const f of task.findings.slice(0, 6)) lines.push(`  - ${f}`);
      }
      lines.push(`- **Summary:** ${task.summary}`);
      lines.push('');
    }
  }
  return lines.join('\n');
}

export async function runSwarmMission(input: SwarmMissionInput, userId = 'default'): Promise<SwarmMission> {
  ensureTables();
  const goal = String(input.goal ?? '').trim();
  if (!goal) throw new Error('Mission goal is required.');
  const target = extractTarget(goal, String(input.target ?? ''));
  const agents = selectSwarmAgents({
    agentIds: Array.isArray(input.agentIds) ? input.agentIds.map(String) : undefined,
    group: input.group === undefined ? undefined : String(input.group),
    category: input.category ?? 'all',
    maxAgents: input.maxAgents,
  });
  if (agents.length === 0) throw new Error('No catalog agents matched the requested selection.');

  const id = `swm_${crypto.randomUUID().slice(0, 8)}`;
  const createdAt = new Date().toISOString();
  const drafts: SwarmTask[] = agents.map((a) => ({
    id: `swt_${crypto.randomUUID().slice(0, 8)}`,
    agentId: a.id,
    agentName: a.name,
    role: a.role,
    category: a.category,
    group: a.group,
    accent: a.accent,
    status: 'queued',
    durationMs: 0,
    toolsUsed: [],
    findings: [],
    summary: '',
  }));
  const placeholder: Omit<SwarmMission, 'reportMd'> = {
    id,
    userId,
    goal,
    target,
    status: 'running',
    createdAt,
    tasks: drafts,
    totals: summarizeMission(drafts),
  };
  const db = getDb();
  db.prepare(
    'INSERT INTO swarm_missions (id, user_id, goal, target, status, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, userId, goal, target, 'running', JSON.stringify(placeholder), createdAt);

  const tasks = await runPool(agents, 5, (agent) => executeTask(agent, goal, target, userId));
  const totals = summarizeMission(tasks);
  const finishedAt = new Date().toISOString();
  const status: SwarmMission['status'] = tasks.some((t) => t.status === 'completed') ? 'completed' : 'failed';
  const mission: SwarmMission = {
    id,
    userId,
    goal,
    target,
    status,
    createdAt,
    finishedAt,
    tasks,
    reportMd: '',
    totals,
  };
  mission.reportMd = buildSwarmReport(mission);
  db.prepare('UPDATE swarm_missions SET status = ?, result_json = ?, finished_at = ? WHERE id = ?').run(
    status,
    JSON.stringify(mission),
    finishedAt,
    id
  );
  return mission;
}

interface MissionRow {
  id: string;
  user_id: string;
  goal: string;
  target: string;
  status: string;
  result_json: string;
  created_at: string;
  finished_at: string | null;
}

function rowToMission(row: MissionRow): SwarmMission {
  try {
    const m = JSON.parse(row.result_json) as SwarmMission;
    return { ...m, reportMd: m.reportMd || '' };
  } catch {
    return {
      id: row.id,
      userId: row.user_id,
      goal: row.goal,
      target: row.target,
      status: row.status as SwarmMission['status'],
      createdAt: row.created_at,
      finishedAt: row.finished_at ?? undefined,
      tasks: [],
      reportMd: '',
      totals: { agents: 0, groups: 0, completed: 0, failed: 0, realToolRuns: 0, findings: 0 },
    };
  }
}

export function listSwarmMissions(userId = 'default', limit = 10): SwarmMission[] {
  ensureTables();
  const rows = getDb()
    .prepare('SELECT * FROM swarm_missions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(userId, Math.max(1, Math.min(50, limit))) as unknown as MissionRow[];
  return rows.map(rowToMission);
}

export function getSwarmMission(userId: string, id: string): SwarmMission | null {
  ensureTables();
  const row = getDb().prepare('SELECT * FROM swarm_missions WHERE user_id = ? AND id = ?').get(userId, id) as
    | MissionRow
    | undefined;
  return row ? rowToMission(row) : null;
}

export function getSwarmCatalog(): {
  agents: CatalogAgent[];
  groups: CatalogAgentGroup[];
  counts: ReturnType<typeof catalogCounts> & { arsenalTools: number };
  byId: Record<string, CatalogAgent>;
} {
  return {
    agents: AGENT_CATALOG,
    groups: AGENT_GROUPS,
    counts: { ...catalogCounts(), arsenalTools: ARSENAL_TOOL_COUNT },
    byId: AGENT_CATALOG_BY_ID,
  };
}
