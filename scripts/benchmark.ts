#!/usr/bin/env npx tsx
/**
 * AURA Benchmark Runner
 * Usage: npx tsx scripts/benchmark.ts [smoke|full]
 */

import { runBenchmark } from '../src/lib/benchmark';

async function main() {
  const tier = (process.argv[2] as 'smoke' | 'full') || 'full';
  const budget = {
    smoke: { maxLatencyMs: 5000, minPassRate: 1.0 },
    full: { maxLatencyMs: 120000, minPassRate: 0.85 },
  }[tier];

  console.log(`🏃 Running AURA ${tier.toUpperCase()} Benchmark...\n`);

  try {
    const report = await runBenchmark(tier);

    // Check budget gates
    const passRate = report.totals.passed / report.totals.total;
    const avgLatency = report.scenarios.reduce((s, r) => s + r.latencyMs, 0) / report.totals.total;

    console.log('\n📊 Budget Gates:');
    console.log(`   Pass Rate: ${(passRate * 100).toFixed(1)}% (required: ${(budget.minPassRate * 100).toFixed(0)}%) ${passRate >= budget.minPassRate ? '✅' : '❌'}`);
    console.log(`   Avg Latency: ${avgLatency.toFixed(0)}ms (max: ${budget.maxLatencyMs}ms) ${avgLatency <= budget.maxLatencyMs ? '✅' : '❌'}`);

    if (passRate < budget.minPassRate) {
      console.error('\n❌ FAILED: Pass rate below threshold');
      process.exit(1);
    }
    if (avgLatency > budget.maxLatencyMs) {
      console.error('\n❌ FAILED: Average latency exceeds budget');
      process.exit(1);
    }

    console.log('\n✅ All budget gates passed!');
    process.exit(0);
  } catch (err) {
    console.error('\n💥 Benchmark crashed:', err);
    process.exit(1);
  }
}

main();