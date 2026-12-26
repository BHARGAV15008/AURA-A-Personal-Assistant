import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { Resource } from '@opentelemetry/resources';
import { SemanticResourceAttributes } from '@opentelemetry/semantic-conventions';

let _sdk: NodeSDK | null = null;

export interface ObservabilityConfig {
  serviceName: string;
  environment: string;
  jaegerEndpoint?: string;
  traceSampleRate: number;
}

export function initObservability(config: ObservabilityConfig) {
  if (_sdk) return _sdk;

  const resource = new Resource({
    [SemanticResourceAttributes.SERVICE_NAME]: config.serviceName,
    [SemanticResourceAttributes.DEPLOYMENT_ENVIRONMENT]: config.environment,
    [SemanticResourceAttributes.SERVICE_VERSION]: process.env.npm_package_version || '1.0.0',
  });

  // Use console exporter for development to avoid Jaeger dependency issues
  const sdk = new NodeSDK({
    resource,
    instrumentations: [getNodeAutoInstrumentations()],
    traceExporter: {
      export: async (spans) => {
        // Console exporter for development
        for (const span of spans) {
          console.log(`[Trace] ${span.name} [${span.spanContext().traceId}]`, {
            duration: span.endTime ? span.endTime[0] - span.startTime[0] : 'ongoing',
            attributes: span.attributes,
          });
        }
      },
      shutdown: async () => {},
    },
  });

  sdk.start();
  console.log('[OpenTelemetry] Initialized (console exporter)');
  
  process.on('SIGTERM', async () => {
    await _sdk?.shutdown();
    process.exit(0);
  });

  _sdk = sdk;
  return sdk;
}

export function shutdownObservability() {
  return _sdk?.shutdown() ?? Promise.resolve();
}

// Custom metrics (in-memory for development; Prometheus in production)
let activeUsers = 0;
let activeSessions = 0;
let queuedTasks = 0;

export function recordVoiceLatency(ms: number): void {
  console.log(`[Metrics] Voice latency: ${ms}ms`);
}

export function recordToolExecution(tool: string, tier: number, ms: number): void {
  console.log(`[Metrics] Tool ${tool} (tier ${tier}): ${ms}ms`);
}

export function recordRequest(success: boolean): void {
  console.log(`[Metrics] Request ${success ? 'success' : 'failed'}`);
}

export function recordCache(hit: boolean): void {
  console.log(`[Metrics] Cache ${hit ? 'hit' : 'miss'}`);
}

export function setActiveUsers(count: number): void {
  activeUsers = count;
}

export function setActiveSessions(count: number): void {
  activeSessions = count;
}

export function setQueuedTasks(count: number): void {
  queuedTasks = count;
}

export interface AuraMetrics {
  voiceLatencyP50: number;
  voiceLatencyP95: number;
  voiceLatencyP99: number;
  toolExecutionLatency: Record<string, number>;
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  toolCallsByTier: Record<number, number>;
  cacheHits: number;
  cacheMisses: number;
  activeUsers: number;
  activeSessions: number;
  queuedTasks: number;
  memoryUsageMb: number;
}

export function getHealthMetrics() {
  return {
    voiceLatencyP50: 0,
    voiceLatencyP95: 0,
    voiceLatencyP99: 0,
    toolExecutionLatency: {},
    totalRequests: 0,
    successfulRequests: 0,
    failedRequests: 0,
    toolCallsByTier: { 0: 0, 1: 0, 2: 0 },
    cacheHits: 0,
    cacheMisses: 0,
    activeUsers,
    activeSessions,
    queuedTasks,
    memoryUsageMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
  };
}

/**
 * Grafana Dashboard JSON (for provisioning)
 */
export const GRAFANA_DASHBOARD = {
  dashboard: {
    title: 'AURA Assistant',
    tags: ['aura', 'assistant'],
    timezone: 'utc',
    panels: [
      {
        title: 'Voice Latency (p50/p95/p99)',
        type: 'graph',
        targets: [
          { expr: 'histogram_quantile(0.50, rate(voice_latency_bucket[5m]))', legendFormat: 'p50' },
          { expr: 'histogram_quantile(0.95, rate(voice_latency_bucket[5m]))', legendFormat: 'p95' },
          { expr: 'histogram_quantile(0.99, rate(voice_latency_bucket[5m]))', legendFormat: 'p99' },
        ],
      },
      {
        title: 'Request Rate',
        type: 'graph',
        targets: [
          { expr: 'rate(requests_total[5m])', legendFormat: 'total' },
          { expr: 'rate(requests_success[5m])', legendFormat: 'success' },
          { expr: 'rate(requests_failed[5m])', legendFormat: 'failed' },
        ],
      },
      {
        title: 'Tool Calls by Tier',
        type: 'graph',
        targets: [
          { expr: 'rate(tool_tier_0[5m])', legendFormat: 'Tier 0 (Silent)' },
          { expr: 'rate(tool_tier_1[5m])', legendFormat: 'Tier 1 (Confirm Once)' },
          { expr: 'rate(tool_tier_2[5m])', legendFormat: 'Tier 2 (Confirm Always)' },
        ],
      },
      {
        title: 'Cache Hit Rate',
        type: 'stat',
        targets: [
          { expr: 'cache_hits / (cache_hits + cache_misses)', legendFormat: 'Hit Rate' },
        ],
      },
      {
        title: 'Active Users / Sessions',
        type: 'graph',
        targets: [
          { expr: 'active_users', legendFormat: 'Users' },
          { expr: 'active_sessions', legendFormat: 'Sessions' },
        ],
      },
      {
        title: 'Queued Background Tasks',
        type: 'graph',
        targets: [
          { expr: 'queued_tasks', legendFormat: 'Queued' },
        ],
      },
    ],
  },
};