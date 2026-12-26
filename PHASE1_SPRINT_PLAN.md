# AURA Phase 1 — MVP (v0.9) Sprint Plan

**Duration**: 6 weeks (3 sprints × 2 weeks)  
**Team**: 2 engineers (1 Full-stack/UX, 1 Agent/ML)  
**Goal**: Auth + multi-user, 40-benchmark CI gate, sandbox hardening → 100 beta users  
**Exit Criteria**: p50 voice ≤1.2s, task success ≥85%, crash-free ≥99%, NPS ≥40

---

## Sprint 1 — Auth & Multi-User Foundation (Weeks 1-2)

### Sprint Goal
Replace single-user demo scope with authenticated per-user sessions, tier-gated access, and persistent settings.

### Tasks

| ID | Task | Owner | Est. | Acceptance Criteria |
|----|------|-------|------|---------------------|
| 1.1 | **Auth Backend** | FE | 3d | |
| | 1.1.1 Add `users` table (id, email, tier, locale, persona_tone, created_at) | | 1d | Migration runs; `DEFAULT_SETTINGS` becomes per-user |
| | 1.1.2 Implement OAuth (Google) + Email OTP flow | | 1.5d | `/api/auth/*` routes: signin, callback, verify-otp, refresh, signout |
| | 1.1.3 JWT access (15min) + rotating refresh tokens; HttpOnly cookies | | 0.5d | Tokens rotate; refresh revokes old; logout clears cookies |
| | 1.1.4 Per-user API tokens (Pro tier) | | 0.5d | `POST /api/auth/tokens` → `{token, prefix}`; scoped to tier |
| 1.2 | **Session & Identity Middleware** | FE | 1.5d | |
| | 1.2.1 Replace `sessionId: 'default'` with `userId` from JWT | | 1d | All 34 routes resolve `userId`; prototype `default`/`voice` sessions removed |
| | 1.2.2 Tier enforcement middleware (Free/Plus/Pro) | | 0.5d | `settings.llmProvider` gated; voice-minutes quota checked at gateway |
| 1.3 | **Database Migration & Seeding** | FE | 1d | |
| | 1.3.1 Add `user_id` FK to: memories, kb_documents, voice_profiles, roe_scopes, tasks, devices, tool_calls, agent_jobs, notifications | | 0.5d | All tables scoped; indexes on `user_id` + common filters |
| | 1.3.2 Migration script (expand-contract: old code works during deploy) | | 0.5d | `npm run db:migrate` idempotent; rollback tested |
| | 1.3.3 Seed: demo user, virtual devices, empty memory/KB | | | |
| 1.4 | **Settings & Profile UI** | FE | 2d | |
| | 1.4.1 Settings view: tier display, persona (tone/language/mode), voice profile, API keys, data deletion | | 1d | `GET/PUT /api/settings` per-user; tier badges visible |
| | 1.4.2 Onboarding flow: welcome → tier select → voice enroll (optional) → persona → done | | 1d | Completes in <2 min; skippable steps |
| 1.5 | **Rate Limits & Quotas** | BE | 1.5d | |
| | 1.5.1 Token-bucket per user + per IP at edge (middleware) | | 0.5d | 429 with `Retry-After`; config via Redis |
| | 1.5.2 Per-tier daily voice-minutes & agent-job quotas | | 0.5d | Plus: 30 min/day; Pro: unlimited; tracked in Redis |
| | 1.5.3 Model budget guards (check ceilings before each LLM call) | | 0.5d | Hard stop at tier limit; graceful degradation message |
| 1.6 | **Tests & CI** | Both | 1d | |
| | 1.6.1 Unit: auth flows, token rotation, tier checks | | 0.5d | Coverage ≥80% on auth middleware |
| | 1.6.2 Integration: signin → chat → tool call → signout | | 0.5d | E2E via Vitest + mocked SSE |

### Sprint 1 Definition of Done
- [ ] Two users can sign in simultaneously, have isolated memories/KB/voice profiles
- [ ] Free tier: local-only mode works; Plus tier: GLM-4.6 cloud works; Pro: API tokens work
- [ ] Voice minutes tracked per user per day; quota enforced at gateway
- [ ] All 34 routes return 401 without auth; 403 for tier violations
- [ ] Migration runs on staging without downtime; rollback verified

---

## Sprint 2 — Benchmark CI Gate & Prompt Cache (Weeks 3-4)

### Sprint Goal
Automate the 40-scenario benchmark as a pre-release gate; achieve 70% prompt-cache hit on persona prefix; regressions blocked.

### Tasks

| ID | Task | Owner | Est. | Acceptance Criteria |
|----|------|-------|------|---------------------|
| 2.1 | **Benchmark Harness Hardening** | BE | 2d | |
| | 2.1.1 Refactor `agent-loop-and-40-benchmark.test.ts` → reusable `BenchmarkRunner` class | | 1d | Configurable scenarios, reporters (JUnit, JSON, markdown), timeout controls |
| | 2.1.2 Add scenario metadata: category, tier, expected_latency_ms, flaky_flag | | 0.5d | CSV/JSON manifest; `npm run bench -- --filter=security` |
| | 2.1.3 Separate **smoke** (10 critical) vs **full** (40) runs | | 0.5d | `npm run bench:smoke` <30s; `npm run bench:full` <3min |
| 2.2 | **Prompt Cache Implementation** | BE | 2d | |
| | 2.2.1 Stable persona prefix extraction (system prompt + saved/global memory + KB hits) | | 1d | Cache key = hash(prefix + model + tools_schema); 70% hit target |
| | 2.2.2 Gateway-level cache (Redis) with TTL = session max-age | | 0.5d | `GET /api/chat` includes `x-prompt-cache: hit|miss` header |
| | 2.2.3 Cache invalidation on memory/KB/settings change | | 0.5d | Pub/sub or DB trigger → `DEL cache:prompt:{userId}:*` |
| 2.3 | **Latency & Cost Telemetry** | BE | 1.5d | |
| | 2.3.1 Per-request breakdown: wake→ASR, ASR→LLM, LLM→tool, tool→TTS, TTS→audio | | 1d | `/api/stats` returns p50/p95/p99 per phase; dashboard tiles |
| | 2.3.2 Cost attribution per user (input/output tokens, voice-min, tool calls) | | 0.5d | Monthly rollup job; `/api/stats?period=month` |
| 2.4 | **CI Pipeline Integration** | Both | 1.5d | |
| | 2.4.1 GitHub Actions: `bench-smoke` on every PR (required check) | | 0.5d | Fails PR if any smoke scenario regresses |
| | 2.4.2 `bench-full` on `main` + release tags (artifact upload) | | 0.5d | JUnit XML → GitHub check run; markdown summary in PR comment |
| | 2.4.3 Performance budget: p50 voice ≤1.2s, task success ≥85% | | 0.5d | Budget enforced as CI gate; `BENCH_BUDGET_JSON` env config |
| 2.5 | **Eval Harness for Prompt/Persona Changes** | BE | 1d | |
| | 2.5.1 Golden-set: 50 anonymized user turns with expected tool/answer | | 0.5d | `npm run eval:golden` → pass/fail + diff report |
| | 2.5.2 Auto-eval on persona prompt diff (CONTRIBUTING.md rule) | | 0.5d | CI step: if `lib/persona.ts` changed → run golden set |

### Sprint 2 Definition of Done
- [ ] `bench-smoke` runs on every PR in <30s; blocks merge on regression
- [ ] `bench-full` runs nightly on `main`; artifacts retained 30 days
- [ ] Prompt cache hit rate ≥70% measured over 1k requests (staging)
- [ ] Latency dashboard shows per-phase p50/p95; alerts if p50 voice >1.2s
- [ ] Golden eval catches persona regressions (manners, language, tier gating)

---

## Sprint 3 — Sandbox Hardening & Beta Prep (Weeks 5-6)

### Sprint Goal
Production-grade tool isolation, immutable audit, crash-free ≥99%, 100 beta onboarding ready.

### Tasks

| ID | Task | Owner | Est. | Acceptance Criteria |
|----|------|-------|------|---------------------|
| 3.1 | **Tool Executor Sandbox** | BE | 2.5d | |
| | 3.1.1 Tier-0/1: in-process (current) with timeout wrapper | | 0.5d | 10s default; configurable per tool; kills on exceed |
| | 3.1.2 Tier-2: container isolation (gVisor / Firecracker / nsjail) | | 1.5d | No network unless `network: true` in schema; FS allow-list; 30s max |
| | 3.1.3 Executor interface: `execute(tool, args, context) → ToolResult` | | 0.5d | Same interface for in-process + container; swap via config |
| 3.2 | **Audit Log Immutability & Reversibility** | BE | 1.5d | |
| | 3.2.1 Append-only `tool_calls` + `security_audit_logs` (no UPDATE/DELETE) | | 0.5d | DB triggers reject mutations; `REVOKE UPDATE, DELETE ON ...` |
| | 3.2.2 24h reversible window: `undoPayload` execution for tier-2 | | 0.5d | `POST /api/receipts/:id/undo` → executes undo; logs reversal |
| | 3.2.3 Tamper-evident hash chain (each row references prev hash) | | 0.5d | `SELECT verify_audit_chain()` returns `ok`/`corrupted_at` |
| 3.3 | **Crash Recovery & Resilience** | Both | 2d | |
| | 3.3.1 Scheduler: single-instance guard (Redis lock) + re-arm on boot | | 0.5d | Dev hot-reload doesn't double-fire; prod worker recovers |
| | 3.3.2 Agent jobs: Redis Streams consumer groups + checkpointing | | 1d | Job survives worker restart; `status: running` → `completed` |
| | 3.3.3 SSE reconnection: client auto-reconnect with `Last-Event-ID` | | 0.5d | No message loss on network blip; latency badge recovers |
| 3.4 | **Observability & Alerting** | BE | 1.5d | |
| | 3.4.1 OpenTelemetry traces: gateway → orchestrator → tools | | 1d | Jaeger/Grafana Tempo; `trace_id` in all logs |
| | 3.4.2 Sentry error tracking (client + server) | | 0.5d | Source maps uploaded; PII scrubbed |
| | 3.4.3 Grafana dashboards: latency, errors, quotas, cache, audit | | | Pre-built JSON; `docker compose -f monitoring.yml up` |
| 3.5 | **Beta Onboarding & Docs** | FE | 1.5d | |
| | 3.5.1 Beta invite flow: email → magic link → tier assign → onboarding | | 1d | 100 invites sent; conversion tracked |
| | 3.5.2 In-app feedback widget (crash, confusion, feature request) | | 0.5d | `/api/telemetry/feedback` → GitHub issue auto-create |
| | 3.5.3 Runbook: common issues, rollback, scaling, data export | | | `docs/RUNBOOK.md` |
| 3.6 | **Load & Chaos Testing** | Both | 1d | |
| | 3.6.1 k6 script: 100 concurrent users, 30 min, mixed chat/voice/tools | | 0.5d | p99 voice <2.5s; error rate <0.1%; no memory leaks |
| | 3.6.2 Chaos: kill worker, kill Redis, kill DB replica → verify recovery | | 0.5d | RTO <30s; RPO = 0 (AOF + pg replication) |

### Sprint 3 Definition of Done
- [ ] Tier-2 tools run in isolated containers; network/FS denied by default
- [ ] Audit log tamper check passes; 24h undo works for delete/message/send
- [ ] Scheduler survives deploy/restart; no duplicate task fires
- [ ] Crash-free sessions ≥99% in 30-min load test (100 concurrent)
- [ ] 100 beta users onboarded; NPS survey sent; feedback triaged
- [ ] Runbook complete; rollback tested on staging

---

## Cross-Sprint Technical Debt (Continuous)

| Area | Action | When |
|------|--------|------|
| **Python Orchestrator Split** | Extract `src/lib/llm.ts` → `orchestrator/` (FastAPI + LangGraph) | Start Sprint 2, finish Sprint 3 |
| **Provider Fallback Chain** | GLM → OpenAI → Gemini → Ollama (config-driven) | Sprint 2 |
| **Voice Pipeline Upgrade** | Web Speech → GLM-ASR websocket + openWakeWord | Sprint 3 (Phase 2 prep) |
| **Mobile PWA** | Service worker, push notifications, offline cache | Sprint 3 |
| **Accessibility** | ARIA, keyboard nav, screen reader, contrast | Continuous |

---

## Resource Allocation

| Role | Sprint 1 | Sprint 2 | Sprint 3 |
|------|----------|----------|----------|
| **Full-stack/UX (Engineer A)** | Auth, UI, Settings, Beta | Benchmark UI, Telemetry dash, Beta widget | Sandbox UI, Runbook, Load test |
| **Agent/ML (Engineer B)** | DB migrations, Quotas, Middleware | Benchmark harness, Prompt cache, Eval, CI | Sandbox runtime, Audit chain, Recovery |

---

## Risk Register & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| OAuth/OTP integration delays | Medium | High | Start Day 1; use Firebase Auth as fallback |
| Prompt cache <70% hit | Low | Medium | Measure early (Sprint 2 Day 1); tune prefix stability |
| Container sandbox complexity | Medium | High | Use gVisor (simpler than Firecracker); scope to tier-2 only |
| Beta recruitment <100 | Low | Medium | Leverage OpenUltron/Maya communities; GitHub sponsors |
| Voice latency >1.2s on real networks | Medium | High | Profile Sprint 2; offline mode as guaranteed fallback |

---

## Phase 1 Exit Checklist (Go/No-Go for Phase 2)

| Criterion | Target | Measurement |
|-----------|--------|-------------|
| **Auth** | 100% routes protected; tier gates work | Automated test suite |
| **Benchmark** | 40/40 green on `main`; smoke on every PR | CI artifacts |
| **Latency** | p50 voice ≤1.2s (cloud) | Grafana dashboard (staging, 1k req) |
| **Task Success** | ≥85% on 40 scenarios | Benchmark report |
| **Crash-Free** | ≥99% sessions | Sentry + load test |
| **Quotas** | Voice-min, agent-jobs enforced | Integration tests |
| **Audit** | Immutable + 24h undo verified | Tamper check + undo test |
| **Beta** | 100 users onboarded; NPS ≥40 | Survey results |
| **Cost** | Blended ≤$1.00/MAU | Cost model + staging telemetry |

---

## Next Phase (Phase 2 — v1.0 Cloud) Preview

| Epic | Scope |
|------|-------|
| **Payments** | Razorpay INR subscriptions (Plus ₹499/mo, Pro ₹1,499/mo); webhook tier sync |
| **Electron Desktop Alpha** | Wrapper + global hotkey + openWakeWord + OS app control (`open_app` real) |
| **On-Device Wake Word** | openWakeWord "Aura" model; browser KWS → native |
| **Telemetry + Eval Harness** | Production OpenTelemetry; automated eval on every deploy |

---

*Generated: December 2026 | Version: 1.0 | Status: Ready for Sprint 1 Kickoff*