# AURA Architecture

Single-user, local-first Next.js application implementing the assistant described in the reference blueprint (`02_AURA_Architecture_Blueprint.pdf`).

## Runtime layers

1. **Experience** — Next.js 16 App Router + React 19 + Tailwind UI (`AuraShell`, 14 sidebar views), `Ctrl/⌘+K` command palette, orb/humanoid assistant looks, 3D Big Bang system universe + interactive 5-layer architecture/flow diagrams, background `GestureRuntimeProvider`.
2. **API surface** — 68 route handlers under `src/app/api/**` plus `src/middleware.ts`. Chat and local reads stay open; execution surfaces pass through the biometric auth gate (server-side session lookup).
3. **Intelligence core** —
   - `src/lib/llm.ts`: streaming chat loop (SSE `token` / `tool_call` / `tool_result` / `citation` / `done`), provider resolution (`resolveAiEndpoints`), deterministic plan routing, failover across configured providers.
   - `src/lib/tools.ts`: 91 core built-in tool descriptors + pure executors, tiered T0/T1/T2, execution-authorization checks for Tier 1+; `getAllToolDescriptors()` combines 91 core + 161 local Cyber/AI-ML arsenal tools (`src/lib/arsenal.ts`, `scripts/arsenal/bridge.py`, Python 3 stdlib) + custom tools for `/api/tools`, MCP, stats/dashboard/telemetry.
   - `src/lib/agent-catalog.ts` + `src/lib/swarm.ts`: 50-agent catalog in 11 groups and deterministic grouped swarm engine (bounded 5-worker pool, real local tool execution, SQLite `swarm_missions`, grouped Markdown report); no cloud LLM planner.
   - `src/lib/agents.ts`, `persona.ts`, `instant-commands.ts`, `workflows.ts`, `scheduler.ts`, `custom-tools.ts`, `tool-sdk.ts`, `mcp.ts`, `rag.ts`, `memory-extract.ts`.
   - `src/lib/pro-tools.ts`: 30 professional system/network/security/research tools with honest REAL/SIMULATED results.
   - `src/lib/model-lab.ts`: eval suites/runs in SQLite, deterministic scoring, conservative budget + timeout runner, regression compare, Markdown export.
4. **Voice & identity** —
   - `src/lib/server-tts.ts` (`/api/tts`): `espeak-ng`/`espeak` WAV first, optional Groq Orpheus MP3, optional Internet Neural Voices (`src/lib/voice-catalog.ts`, `/api/voice/catalog`: Edge/ElevenLabs/OpenAI with availability flags), explicit 503 browser fallback; `client-tts.ts` plays it and exposes `stopAllSpeech()`.
   - `src/lib/server-stt.ts` (`/api/voice/stt`): Groq Whisper transcription with model fallback; no fabricated output.
   - `src/lib/voice-clone.ts` (`/api/voice/clone`): voice demo cloning — analyzes F0/register with autocorrelation over a WAV or ffmpeg-decoded upload, stores the demo server-side (`data/voice_clones`, mode `0600`) and maps it to a curated neural base voice with a pitch tag (`acoustic-neural-twin`), or creates an ElevenLabs instant clone when `ELEVENLABS_API_KEY` is set (`elevenlabs-instant`). `/api/tts` accepts `clone:<id>` voice IDs.
   - `src/lib/voiceprint.ts`: server-side feature extraction (32-D spectral embedding + 64-pt RMS envelope), scoring (0.70 spectral / 0.22 envelope / 0.08 duration, flat-tone penalty), enrollment and verification.
   - `src/lib/auth-gate.ts`: face enrollment, single-use liveness challenges, multi-frame liveness verification, descriptor matching, server-issued SQLite sessions (voice/face factors, 15 min TTL), lock/status/delete.
   - `src/lib/face-descriptor.ts`: 40-D signature from MediaPipe landmarks; `src/lib/mediapipe-client.ts` loads local vendored assets.
5. **OS control & gesture** —
   - `src/lib/desktop.ts`, `pointer.ts`, `sway-ipc.ts`: real capability detection and execution (Wayland Sway/I3, X11 `xdotool`, `wtype`, `grim`, clipboard, media, brightness, apps).
   - `src/components/GestureRuntimeProvider.tsx`, `gesture-engine.ts`, `gesture-config.ts`, `clap-detector.ts`: MediaPipe hand tracking, 39 gesture mappings, adaptive RMS clap detection, coalesced/smoothed cursor, press/drag/release safety, command dispatch.
6. **Data** — SQLite via Node's built-in `node:sqlite` (`src/lib/db.ts`), path from `AURA_DB_PATH`; local JSON workspace under `data/` and demo audio under `data/voice_clones/`. 37 tables cover users/sessions/auth, memories, KB documents/chunks, tool calls, action receipts, audit chain, tasks/notifications, voice profiles, voice clones, face profiles, auth sessions, ROE scopes, eval suites/runs, swarm missions, settings. Prompt-prefix caching is in-memory with a 5-minute TTL (`src/lib/prompt-cache.ts`), not Redis.
7. **Security & policy** — `policy.ts` redaction (keys, tokens, credentials, Luhn cards, OTPs, env secrets) applied to assistant output, tool results, clipboard reads and stored eval outputs; `audit-chain.ts`; ROE `requireScope` gate in `src/lib/security/*`; permission tiers and Tier-2 chat confirmations.

8. **Observability & health** — `GET /api/health/live` (process/host uptime), `GET /api/health/ready` (SQLite probe + WAL journal mode + prompt-cache stats, 503 on DB failure), `GET /api/telemetry` (P50/P95/P99 assistant latency, tool usage by tool/tier, prompt-cache stats, system + audit snapshots) and `GET /api/stats/prompt-cache`.

## Request flow (chat)

`ChatView` → `POST /api/chat` (SSE) → instant-command fast path (`instant-commands.ts`) → `runAgentLoop` (`llm.ts`) resolving configured provider endpoints → tool calls validated by tier and `hasAuthorizedExecutionSession(sessionId)` for Tier 1+ → results redacted → streamed response + optional deterministic plan routes (including Model Lab tools).

## Auth gate flow

1. Client sends only `x-auth-session`.
2. Middleware matches protected rules, looks up the SQLite session row, evaluates policy mode (`voice-or-face`, `strict-mfa`, `face-only`, `voice-only`, `disabled`) and returns 403 on failure.
3. Sessions are created exclusively inside `verify-face` (liveness + descriptor match) and `/api/voice-profiles/verify` (server-side audio score + spoken challenge when STT configured). Optional `sessionId` merges factors for strict MFA.
4. Chat/instant routes check the same session for side-effect tool/command authorization; Tier-0 reads remain usable unverified.

## Voice pipeline

- **Output**: text → redaction → `/api/tts` → `espeak-ng` (offline, Linux) or Groq Orpheus (if `GROQ_TTS_MODEL`), or a selected Internet Neural Voice / `clone:<id>` voice → audio bytes; on 503/unavailable the client falls back to Web Speech `speechSynthesis`.
- **Voice Studio**: 17 curated Edge/ElevenLabs/OpenAI voices (`/api/voice/catalog`) plus voice demo cloning (`/api/voice/clone`); cloned demos are stored locally and mapped to an acoustic twin or ElevenLabs instant clone.
- **Input**: browser MediaRecorder / SpeechRecognition → optional server `/api/voice/stt` (Groq Whisper) for real transcription; `/api/voice/asr/ws` remains a 501 placeholder; no offline ASR model bundled.

## Model Lab

`eval_suites` / `eval_runs` in SQLite → runner resolves configured provider targets → direct OpenAI-compatible `/chat/completions` calls (20 s timeout, `max_tokens` always capped, overall run timeout) → conservative per-call worst-case budget check → deterministic assertion scoring → redacted outputs and metrics stored → compare/export via API and `ModelLabView`.

## Deployment

- **Local**: `npm run dev` / `npm run build && npm start`; database in `AURA_DB_PATH`.
- **Docker**: multi-stage Dockerfile (Node 22 Alpine) copying `.next/standalone`, `.next/static`, `public`; runs as unprivileged `node` user with `/app/data` volume.
- **Desktop**: Electron main (`electron/main.ts`) spawns the bundled standalone server on a free loopback port using host Node (`AURA_NODE_BIN` override) with DB under Electron `userData`; backend `dist-electron/` bundled by esbuild; Forge config packages `.next/standalone` + icon.

The cloud/multi-region topology (Postgres + pgvector, Redis, multi-replica orchestrator) in the reference blueprint remains aspirational and is not implemented in this single-user local build.
