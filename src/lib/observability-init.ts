import { initSentry } from './sentry';
import { initObservability } from './opentelemetry';
import { getHealthMetrics } from './opentelemetry';

let initialized = false;

export function initObservabilityStack() {
  if (initialized) return;
  initialized = true;

  // Initialize Sentry
  initSentry();

  // Initialize OpenTelemetry
  initObservability({
    serviceName: 'aura-assistant',
    environment: process.env.NODE_ENV || 'development',
    jaegerEndpoint: process.env.JAEGER_ENDPOINT,
    traceSampleRate: parseFloat(process.env.TRACE_SAMPLE_RATE || '0.1'),
  });

  // Health check interval
  if (process.env.NODE_ENV === 'production') {
    setInterval(() => {
      const metrics = getHealthMetrics();
      console.log('[Health]', JSON.stringify(metrics));
    }, 60000);
  }

  console.log('[Observability] Stack initialized');
}