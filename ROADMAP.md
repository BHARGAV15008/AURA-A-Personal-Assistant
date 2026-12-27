# AURA Roadmap

Living status for the single-user, local-first personal build. The original multi-user SaaS phase plan (beta users, paid tiers, regional cloud) is kept in the reference proposal PDFs and no longer drives this deployment.

## Delivered

### Core assistant
- Streaming SSE chat, tool loop, instant-command fast path, markdown + GFM rendering
- 10 specialist agent modes with deterministic plan routing and persona variants
- **252 built-in tool descriptors**: 91 core chat tools across Tier 0/1/2 (52 read/info, 31 confirm-once, 8 confirm-every-time) including system/network/security/research tools, plus **161 deterministic read-only Cyber/AI-ML arsenal tools** (105 cyber + 56 AI/ML, Python 3 stdlib bridge)
- Memory graph, RAG knowledge base, saved facts, global memory → web → AI pipeline
- Knowledge base, digitalisation scanner, task scheduler with notifications
- 3D system graph (running-process nodes, activity links, FX, fullscreen), orb/humanoid looks
- 14 sidebar views, command palette, settings persistence
- **Agent Swarm**: 50 specialist agents in 11 domain groups (30 cyber, 17 AI/ML, 3 core) with deterministic grouped local-tool execution, SQLite-persisted missions, grouped Markdown report export, UI panel (`SwarmPanel`) and API (`/api/agents/catalog`, `/api/agents/swarm`, `/api/agents/swarm/:id`)
- Tools view upgraded with 250 ms debounced search, family filters (All/Core/Cyber arsenal/AI-ML arsenal) and 24-per-page pagination

### Security, auth & safety
- Server-issued voice/face biometric sessions (SQLite, 15 min TTL, `x-auth-session` only)
- Voice enrollment/verification from real audio with server-side feature extraction and spoken challenge
- Face liveness challenge across multi-frame capture (geometry consistency, action detection, descriptor match)
- Middleware gate on tool execution, gesture/pointer execution, Model Lab runs, workflows, swarm missions, MCP, tool SDK, security mutations
- Redaction of assistant output, tool results, clipboard reads, instant replies and stored eval outputs
- ROE-gated security connectors with REAL/SIMULATED badges and audit trail

### Voice & gesture
- Real server TTS (`espeak-ng` / optional Groq Orpheus) with explicit browser fallback
- Optional **Internet Neural Voices** (17 curated: 11 Edge Neural via optional `edge-tts`, 3 ElevenLabs, 3 OpenAI) with honest per-provider availability flags and explicit 503 fallback reasons
- **Voice demo cloning** (`GET/POST/DELETE /api/voice/clone`): F0/register analysis from a demo upload, curated base-voice acoustic twin (`acoustic-neural-twin`) or ElevenLabs instant clone when `ELEVENLABS_API_KEY` is set; clone is selectable from Voice & Vault and `clone:<id>` voice IDs resolve in `/api/tts`
- **Conversation sync / behavior switching**: English + Hinglish companion and custom persona requests, persisted as `companionMode` / `customPersona`, with `[[SET_MODE:…]]` / `[[SET_PERSONA:…]]` stream tags stripped before display
- Real server STT (Groq Whisper) with explicit unavailable/browser fallback — no fabricated transcripts
- Background gesture runtime with local MediaPipe assets, 39 gestures with symbols and demos, remapping
- Real OS pointer backend (persistent Sway IPC, `swaymsg`, `xdotool` fallback) with press/drag/release safety

### Evaluation
- Model Lab: SQLite suites/runs, multi-provider targets, deterministic scoring, latency/token/cost metrics, budget cap + timeouts, compare, Markdown/JSON export, UI and chat tools

### Packaging & docs
- Next `standalone` output + esbuild Electron bundle + `prepare-desktop` asset staging + Forge config
- Multi-stage Dockerfile + docker-compose volume
- Working ESLint 10 flat config (`eslint-config-next`), typecheck, 28 test files / 140 tests, 40-scenario benchmark
- Dead code removed (`auth-middleware.ts`, `sandbox.ts`); clap-detector extracted into `src/lib/clap-detector.ts`; workflow template array indexing fixed
- **Health & observability**: `/api/health/live`, `/api/health/ready` (SQLite + WAL + prompt-cache probe), `/api/telemetry` with P50/P95/P99 latency percentiles, and an in-memory 5-minute prompt-prefix cache with stats (`/api/stats/prompt-cache`)
- Synced `API.md`, `OPENULTRON_FEATURE_MAP.md`, `.env.example`; refreshed README, architecture, stack, security, roadmap, contributing docs

## Optional next steps

| Area | Idea |
|---|---|
| Voice | Bundle offline Whisper/Piper (or extend streaming ASR beyond the 501 placeholder); improve voiceprint discrimination/anti-spoofing; upgrade the local acoustic-twin voice clone to a true self-hosted zero-shot model; optional Redis-backed prompt cache |
| Desktop | Finish Electron installer generation/signing once the Electron binary is downloadable; verify desktop shell end-to-end |
| Testing | Add component-level tests for `GestureRuntimeProvider`; consider splitting the largest modules (`tools.ts`, `llm.ts`, provider) |
| Features | AI Red-Team Lab, Startup Security Baseline, Repo Copilot PR preflight, Ops digest; optional Dhiyami items intentionally not ported: Redis/ETag cache middleware, TOTP 2FA, `<think>` stream filter, ADHD concise mode, OCR via tesseract, OLED/mobile/PWA/Tauri shells, live window voice trigger, `/v1/ops/*` routes, Sway IPC cursor, background float popup (the Big Bang 3D universe and interactive 5-layer architecture/flow diagrams were ported) |
| Cleanup | Remove legacy multi-user/billing surfaces not used by the personal build; refresh stale planning docs |

## Standing regression gate

The 40-scenario benchmark (task success, manners, EN/HI, RAG grounding, confirmation, security ROE refusals) plus the Vitest suite must stay green for every change.
