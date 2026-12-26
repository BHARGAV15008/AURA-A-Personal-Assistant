# Contributing to AURA

## Setup

See the [README](README.md) quickstart. Install with `npm install --legacy-peer-deps`; Node >= 22.5 is required. Voice/face/gesture features need a Chromium browser with camera/microphone; desktop/security features need the relevant Linux binaries to be REAL (`dig` works out of the box; others degrade gracefully with capability reporting).

## Ground rules

1. **Honesty first** — every simulated capability carries a SIMULATED badge and a documented production path. Never fabricate transcripts, audio, telemetry or tool results.
2. **ROE gate is sacred** — target-touching security tools must call `requireScope`; a PR that weakens the gate is rejected.
3. **Server-side authority** — biometric sessions and feature extraction stay server-side; never trust client-asserted auth factors or embeddings.
4. **Routes stay thin** — parse, authorise, call a lib service, stream typed events.
5. **Manners are behaviour under test** — persona/prompt changes must keep the 40-scenario benchmark green (task success, confirmation, EN/HI, RAG grounding, ROE refusals).
6. **No emojis in UI or logs**; Lucide icons only. Conventional commits (`feat:`, `fix:`, `docs:`, `chore:`).

## Before opening a change

```bash
npm run lint
npm run typecheck
npm run test
npm run build
```

- ESLint uses flat config `eslint.config.mjs` (Next core-web-vitals + TypeScript rules); CI fails on lint errors.
- Keep `API.md`, `OPENULTRON_FEATURE_MAP.md`, `README.md` and `.env.example` in sync with behaviour changes.

## Adding tools

- Chat tool: descriptor (name, description, JSON schema, tier) + pure executor case in `src/lib/tools.ts`; add deterministic routing in `src/lib/llm.ts` when phrases should map without the model. Tier 1+ must honour `options.executionAuthorized`.
- Professional tool: `src/lib/pro-tools.ts` returning `{ ok, badge: 'REAL' | 'SIMULATED', data }` with capability detection.
- Security connector: same contract + `requireScope()` + REAL/SIMULATED badge. Tests must cover: refusal-without-ROE, badge presence, binary-absent skip.

## Testing pyramid

Vitest unit/integration (`tests/`, isolated temp SQLite via `tests/setup.ts`, no real network/OS actions) → tool contract suite (`tests/tool-contract.test.ts`) → agent loop/40-scenario benchmark (`tests/agent-loop-and-40-benchmark.test.ts`) → benchmark scripts (`npm run bench:smoke|full`). Coverage includes Sway IPC/pointer backends, custom tools, workflows, filesystem safety, LLM failover, clap detection and gesture config.

## Where things live

- App routes: `src/app/api/**`, pages in `src/app`; UI in `src/components` (+ `components/views`)
- Core libraries: `src/lib` (tools, llm, auth-gate, voiceprint, model-lab, desktop, gesture-engine, security)
- Electron shell: `electron/`; bundling scripts in `scripts/build-electron.mjs`, `scripts/prepare-desktop.mjs`
- Tests: `tests/`; benchmarks: `scripts/benchmark.ts`
- Docs: `README.md`, `API.md`, `ARCHITECTURE.md`, `OPENULTRON_FEATURE_MAP.md`, `SECURITY.md`, `TECH_STACK.md`, `ROADMAP.md`, plus reference PDFs/DOCX and diagrams in the repo root
- Cost planning: `scripts/cost_model.py` (business-plan reference, not part of the single-user runtime)
