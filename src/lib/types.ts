export type AgentMode =
  | 'general'
  | 'developer'
  | 'researcher'
  | 'aiml'
  | 'projects'
  | 'security'
  | 'pentest'
  | 'monitoring'
  | 'forensics'
  | 'ethicalhacking';
export type PersonaTone = 'formal' | 'friendly';
export type AuraLanguage = 'en' | 'hi';
export type PermissionTier = 0 | 1 | 2;
export type ExecutionBadge = 'REAL' | 'SIMULATED';

export type LlmProviderOption =
  | 'auto'
  | 'glm'
  | 'openai'
  | 'gemini'
  | 'openrouter'
  | 'groq'
  | 'nvidia'
  | 'anthropic'
  | 'ollama'
  | 'custom'
  | 'local';

export interface AuraSettings {
  mode: AgentMode;
  tone: PersonaTone;
  language: AuraLanguage;
  wakeWord: string;
  autoSpeak: boolean;
  llmProvider: LlmProviderOption;
  customAiBaseUrl?: string;
  customAiModel?: string;
  customAiApiKey?: string;
  activeVoiceProfileId: string | null;
  /** Voice HUD core look — the neural orb, or the Sentinel humanoid hologram (OpenUltron look toggle). */
  orbStyle: 'orb' | 'humanoid';
  /** Optional internet neural voice ID (Edge / ElevenLabs / OpenAI). Empty = server default pipeline. */
  internetVoiceId: string;
  internetVoiceProvider: 'auto' | 'edge' | 'elevenlabs' | 'openai';
  /** Deterministic fast path for time/volume/media/lock/screenshot/etc. without an AI call. */
  instantCommands: boolean;
  /** When clicking a window in the Windows/System view, actually focus it on the OS (swaymsg). Off = just select in AURA. */
  autoFocusWindows: boolean;
  /** Run AURA in fullscreen kiosk mode for system control. */
  fullscreenMode: boolean;
  /** Hidden companion mode activated dynamically via conversation ("friend", "girlfriend", "romantic"). */
  companionMode?: 'none' | 'friend' | 'girlfriend' | 'romantic';
  /** Dynamic custom persona ("strict startup investor", "teacher", etc.) set via any-language request. */
  customPersona?: string;
}

export const DEFAULT_SETTINGS: AuraSettings = {
  mode: 'general',
  tone: 'friendly',
  language: 'en',
  wakeWord: 'Aura',
  autoSpeak: false,
  llmProvider: 'auto',
  customAiBaseUrl: '',
  customAiModel: '',
  customAiApiKey: '',
  activeVoiceProfileId: null,
  orbStyle: 'orb',
  internetVoiceId: '',
  internetVoiceProvider: 'auto',
  instantCommands: true,
  autoFocusWindows: true,
  fullscreenMode: false,
  companionMode: 'none',
  customPersona: '',
};

export interface ToolResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  badge?: ExecutionBadge;
}

export interface ToolDescriptor {
  name: string;
  category: string;
  description: string;
  tier: PermissionTier;
  costEstimate: string;
  parameters: Record<string, unknown>;
}

/* ── Model Lab (prompt / model evaluations) ─────────────────────────────── */

export type EvalMatchMode = 'contains' | 'exact' | 'regex' | 'none';

export interface EvalCase {
  id: string;
  input: string;
  expected?: string;
  match: EvalMatchMode;
  caseSensitive?: boolean;
  mustNotContain?: string[];
  maxTokens?: number;
}

export interface EvalSuite {
  id: string;
  userId: string;
  name: string;
  description: string;
  systemPrompt: string;
  cases: EvalCase[];
  createdAt: string;
  updatedAt: string;
}

export interface EvalCaseInput {
  id?: string;
  input: string;
  expected?: string;
  match?: EvalMatchMode;
  caseSensitive?: boolean;
  mustNotContain?: string[];
  maxTokens?: number;
}

export interface EvalSuiteInput {
  name: string;
  description?: string;
  systemPrompt?: string;
  cases: EvalCaseInput[];
}

export interface ModelTargetOption {
  provider: string;
  model: string;
  label: string;
  local: boolean;
}

export interface EvalTargetSpec {
  provider: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
}

export interface EvalTargetResult {
  provider: string;
  model: string;
  label: string;
  total: number;
  passed: number;
  failed: number;
  errors: number;
  passRate: number;
  promptTokens: number;
  completionTokens: number;
  tokensEstimated: boolean;
  estimatedCostUsd: number;
  pricingFallbackUsed: boolean;
  avgLatencyMs: number;
}

export interface EvalCaseResult {
  caseId: string;
  input: string;
  expected?: string;
  match: EvalMatchMode;
  provider: string;
  model: string;
  targetLabel: string;
  passed: boolean;
  reason: string;
  error?: string;
  output: string;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  tokensEstimated: boolean;
  estimatedCostUsd: number;
  pricingFallbackUsed: boolean;
}

export type EvalRunStatus = 'completed' | 'budget_exceeded' | 'failed';

export interface EvalRun {
  id: string;
  userId: string;
  suiteId: string;
  suiteName: string;
  status: EvalRunStatus;
  targets: EvalTargetResult[];
  budgetUsd: number;
  estimatedCostUsd: number;
  pricingFallbackUsed: boolean;
  promptTokens: number;
  completionTokens: number;
  tokensEstimated: boolean;
  totalCases: number;
  plannedCalls: number;
  totalCalls: number;
  passedCalls: number;
  failedCalls: number;
  avgLatencyMs: number;
  durationMs: number;
  results: EvalCaseResult[];
  error?: string;
  startedAt: string;
  finishedAt: string;
}

export type EvalRunSummary = Omit<EvalRun, 'results'>;

export interface EvalComparison {
  baseline: {
    id: string;
    suiteName: string;
    passRate: number;
    avgLatencyMs: number;
    estimatedCostUsd: number;
    promptTokens: number;
    completionTokens: number;
  };
  candidate: {
    id: string;
    suiteName: string;
    passRate: number;
    avgLatencyMs: number;
    estimatedCostUsd: number;
    promptTokens: number;
    completionTokens: number;
  };
  delta: {
    passRate: number;
    avgLatencyMs: number;
    estimatedCostUsd: number;
    promptTokens: number;
    completionTokens: number;
  };
  cases: Array<{
    caseKey: string;
    caseId: string;
    input: string;
    targetLabel: string;
    baselinePassed: boolean | null;
    candidatePassed: boolean | null;
    status: 'improved' | 'regressed' | 'unchanged' | 'added' | 'removed';
    baselineError?: string;
    candidateError?: string;
  }>;
}

export interface MemoryNode {
  id: string;
  profileId: string;
  category: 'preference' | 'person' | 'goal' | 'fact' | 'routine';
  content: string;
  confidence: number;
  provenance: string;
  createdAt: string;
}

export interface KbDocument {
  id: string;
  filename: string;
  sizeBytes: number;
  chunkCount: number;
  createdAt: string;
}

export interface KbSearchHit {
  chunkId: string;
  docId: string;
  filename: string;
  chunkText: string;
  score: number;
}

export interface SmartDevice {
  id: string;
  name: string;
  room: string;
  capability: 'switch' | 'dim' | 'fan' | 'thermostat';
  state: Record<string, unknown>;
  lastSeen: string;
}

export interface VoiceProfile {
  id: string;
  userId: string;
  name: string;
  language: AuraLanguage;
  tone: PersonaTone;
  isPrimary: boolean;
  consentDeclared: boolean;
  consentText: string;
  envelope: number[];
  /** 32-D spectral voiceprint (MFCC + spectral shape); absent on legacy profiles. */
  embedding?: number[];
  hasVoiceprint?: boolean;
  durationMs: number;
  cv: number;
  cloningEngine: string;
  createdAt: string;
}

export interface RoeScope {
  id: string;
  targets: string[];
  windowStart: string;
  windowEnd: string;
  authorizationRef: string;
  notes: string;
  active: boolean;
  createdAt: string;
}

export interface AgentJob {
  id: string;
  type: 'research' | 'coding-note' | 'daily-plan' | 'code-review' | 'recon-report';
  input: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  stages: Array<{ name: string; status: 'pending' | 'running' | 'done' | 'failed'; detail?: string }>;
  reportMd: string;
  createdAt: string;
  updatedAt: string;
}

export interface LiveTask {
  id: string;
  title: string;
  kind: 'reminder' | 'monitor' | 'recon-check';
  schedule: string;
  payload: Record<string, unknown>;
  nextRunAt: string;
  enabled: boolean;
  createdAt: string;
}

export interface TaskRun {
  id: string;
  taskId: string;
  status: 'running' | 'completed' | 'failed';
  summary: string;
  firedAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  kind: string;
  sourceId: string | null;
  read: boolean;
  createdAt: string;
}

export interface ChatSseEvent {
  event: 'token' | 'tool_call' | 'tool_result' | 'citation' | 'done';
  data: Record<string, unknown>;
}

export interface DigitalisedEntity {
  kind: 'url' | 'ip' | 'email' | 'cve' | 'date' | 'amount' | 'heading';
  value: string;
}

export interface DigitalisedDoc {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  magicSignature: string;
  entropy: number;
  histogram: number[];
  dimensions: { width: number; height: number } | null;
  pageCount: number | null;
  extractedText: string;
  entities: DigitalisedEntity[];
  badge: ExecutionBadge;
  engine: string;
  indexedKbDocId: string | null;
  createdAt: string;
}

export type PlanTier = 'free' | 'plus' | 'pro';

export interface AuraUser {
  id: string;
  email: string;
  displayName: string;
  tier: PlanTier;
  locale: AuraLanguage;
  createdAt: string;
}

export interface ActionReceipt {
  id: string;
  userId: string;
  tool: string;
  tier: PermissionTier;
  argsSummary: string;
  status: 'executed' | 'confirmed' | 'undone' | 'blocked';
  reversibleUntil: string | null;
  undoPayloadJson: string | null;
  createdAt: string;
}

export interface QuotaSnapshot {
  tier: PlanTier;
  dailyChatLimit: number;
  dailyChatUsed: number;
  dailyAgentLimit: number;
  dailyAgentUsed: number;
  dailyVoiceMinLimit: number;
  dailyVoiceMinUsed: number;
}
