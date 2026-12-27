# AURA — Tech Stack Documentation

This document describes the **actual technologies, libraries, runtime services, and design decisions implemented in this repository**. The multi-region production blueprint from the reference PDFs is listed separately at the end and is **not** implemented here.

**Verified environment (this build):** Node.js v26.15.1 locally (engine `>=22.5.0`; CI uses Node 22), npm 12.2.3, Next.js 16.5.3, React 19.3.1, TypeScript 5.9.3, SQLite via built-in `node:sqlite`. Versions below reflect the installed lockfile; `package.json` ranges may be wider.

---

## 1. Stack at a Glance

| Layer | Technology | Version | Role |
|---|---|---|---|
| **Runtime** | Node.js | `>=22.5.0` (verified 26.15.1) | Server runtime; required for built-in `node:sqlite` |
| **Framework** | Next.js (App Router, Turbopack dev) | 16.5.3 | UI + 68 API route handlers in one deployable; `standalone` output |
| **UI library** | React / React DOM | 19.3.1 | Interactive single-page shell with 14 sidebar views |
| **Language** | TypeScript (strict) | 5.9.3 | End-to-end typed frontend, backend, Electron, tests |
| **Styling** | Tailwind CSS + `@tailwindcss/postcss` | 4.3.5 | Utility-first styling plus custom CSS variables |
| **Icons** | lucide-react | 0.469.0 | UI icons |
| **Markdown** | react-markdown + remark-gfm | 10.1.0 / 4.0.1 | Assistant reply rendering with GFM tables/tasks |
| **Database** | SQLite via Node built-in `node:sqlite` (`DatabaseSync`) | Node built-in | Local-first persistence, 37 tables, no ORM/native addon |
| **LLM access** | OpenAI-compatible HTTP (`fetch`) | — | GLM/Z.ai, Groq, NVIDIA NIM, Anthropic-compatible, OpenAI, Gemini, OpenRouter, Ollama |
| **Speech output** | `espeak-ng`/`espeak`, optional Groq Orpheus, optional Internet Neural Voices (Edge/ElevenLabs/OpenAI), browser Web Speech | — | Real TTS with explicit fallbacks |
| **Speech input** | Browser Web Speech API / MediaRecorder, Groq Whisper | — | Real STT; no fabricated transcripts |
| **Vision / gestures** | `@mediapipe/tasks-vision` (vendored WASM + models) | 1.5.0 | Hand landmarks (gestures) and face landmarks (liveness/enrollment) |
| **Biometrics** | Custom server-side voiceprint + 40-D face descriptor | — | Challenge-response sessions stored in SQLite |
| **OS control** | Sway IPC Unix socket, `swaymsg`, `xdotool`, `wtype`, `grim`, `wl-copy`, media/brightness CLIs | — | Capability-probed desktop automation |
| **Desktop shell** | Electron + electron-forge + esbuild | 28.3.3 / 8.1.2 | Loopback server spawn, tray, preload, packaging config |
| **Container** | Docker multi-stage on `node:22-alpine` | — | Unprivileged runtime, persistent `/app/data` volume |
| **Testing** | Vitest | 2.1.9 | 28 test files / 140 tests |
| **Lint / types** | ESLint flat config + `eslint-config-next`, `next typegen && tsc --noEmit` | ESLint 10.17.0 | 0 lint errors; clean typecheck |
| **CI** | GitHub Actions | — | Lint, typecheck, tests, benchmark, build, Docker |
| **Observability (optional)** | OpenTelemetry packages, Sentry packages | see §10 | Present but inert without configuration |
| **Scripts** | TypeScript (`tsx`), Python 3 | — | Benchmarks, cost model, eval harness, mockup generator, Cyber/AI-ML arsenal packs + JSON bridge |

---

## 2. Frontend Stack

| Concern | Choice | Notes |
|---|---|---|
| Rendering | Next.js 16 App Router + React 19 | Single route (`/`) renders the assistant shell; views switch client-side |
| State / data | React hooks + `fetch` + SSE | No external state library |
| Styling | Tailwind CSS 4 (`@tailwindcss/postcss`), `globals.css` | Dark local-first theme, custom properties |
| Streaming | Server-Sent Events (SSE) | Token, tool-call, tool-result, citation events |
| Markdown | `react-markdown` + `remark-gfm` | Tables, task lists, code blocks |
| Icons | `lucide-react` | Consistent outline icon set |
| 3D Big Bang universe | Custom 2D-canvas 3D engine (`SystemGraph3D.tsx`, `system-graph/universe3d.ts`, `DetailsPanel.tsx`) | No Three.js dependency; hollow crystalline Star-Octahedron core, nested tilted orbit lanes with lane guides, camera presets, 360° rotation, free pan, 0.35x–4.0x zoom, curved plasma links, peak-zoom cards, fullscreen, interactive architecture/flow diagrams |
| Gesture symbols | SVG/CSS components (`GestureVisuals.tsx`) | Animated illustrative hand symbols |
| Brand & assistant visuals | `AuraBrandLogo`, `AuraOrb`, `AuraHumanoid`, `AuraCore`, `Waveform` | Holographic 24-tick azimuth crest, Star-Octahedron orb, and humanoid display modes |
| Camera runtime | `GestureRuntimeProvider`, `VisionModePanel`, `mediapipe-client.ts` | Background camera loop; throttled when tab is hidden |

**Views (14 sidebar entries):** Home, Dashboard, Chat, Voice & Vault, Digitalisation, Visualisation, Memory, Knowledge, Tools, Model Lab, Agents & Tasks, Security, Gesture Control (includes embedded System Control), Settings. A `Ctrl/⌘+K` command palette is available globally.

**Security headers** are configured in `next.config.ts`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`.

---

## 3. Backend & API Stack

| Concern | Implementation |
|---|---|
| HTTP layer | Next.js App Router Route Handlers (`src/app/api/**/route.ts`) — **68 routes** |
| Auth gate | `src/middleware.ts` validates `x-auth-session` against SQLite for protected surfaces |
| Chat streaming | `POST /api/chat` returns SSE; agent loop in `src/lib/llm.ts` |
| Tool execution | `POST /api/tools/run` (gated), `src/lib/tools.ts`, `src/lib/pro-tools.ts`, `custom-tools.ts`, `tool-sdk.ts`, `mcp.ts`; **252 built-in descriptors** (91 core + 161 Cyber/AI-ML arsenal via `scripts/arsenal/bridge.py`, Python 3 stdlib), plus enabled custom tools (11 seeded templates → 263 entries on a fresh profile) |
| Agent swarm | `GET /api/agents/catalog`, `GET/POST /api/agents/swarm`, `GET /api/agents/swarm/:id` (JSON/Markdown) — 50 agents in 11 groups, deterministic local tool execution, SQLite `swarm_missions` |
| Model evaluation | `/api/model-lab`, `/api/model-lab/suites`, `/api/model-lab/runs` |
| Voice | `/api/tts`, `/api/voice/stt`, `/api/voice/asr/ws` (501 placeholder), `/api/voice/session`, `/api/voice/catalog`, `/api/voice/clone`, `/api/voice-profiles/*` |
| Biometrics | `/api/auth-gate` (`verify-face`, etc.), `/api/voice-profiles/challenge`, `/api/voice-profiles/verify` |
| Health & telemetry | `/api/health/live`, `/api/health/ready`, `/api/telemetry`, `/api/stats/prompt-cache` |
| OS / gesture | `/api/gesture`, `/api/system/desktop`, `/api/system/graph`, `/api/system/icon` |
| Security | `/api/security/roe`, `/api/security/connectors`, `/api/security/offline`, `/api/security/audit`, `/api/security/report` |
| Knowledge / memory | `/api/memories`, `/api/kb/documents`, `/api/kb/search`, `/api/digitalisation/scan` |
| Workflows / tasks | `/api/workflows`, `/api/workflows/run`, `/api/tasks`, `/api/agents`, `/api/scheduler`-backed jobs |
| Legacy surfaces | `/api/auth/*`, `/api/billing`, `/api/beta/*`, `/api/devices`, `/api/privacy`, etc. remain for compatibility; not the personal deployment model |

API details and request/response contracts are documented in [`API.md`](API.md).

---

## 4. Data & Persistence

- **Engine:** SQLite via Node's built-in `node:sqlite` (`DatabaseSync`). No `better-sqlite3`, no ORM, no native compilation.
- **Location:** `AURA_DB_PATH` (default `./data/aura.db`); Electron uses the app `userData` directory. Voice-clone demo audio is stored beside it under `data/voice_clones/` (mode `0600`).
- **SQLite tables (37):**

| Domain | Tables |
|---|---|
| Auth & users | `users`, `auth_sessions`, `sessions`, `api_tokens`, `beta_invites`, `usage_quotas`, `devices` |
| Assistant | `messages`, `memories`, `tool_calls`, `action_receipts`, `agent_jobs`, `live_tasks`, `task_runs`, `notifications`, `settings`, `feedback`, `custom_tools` |
| Knowledge | `kb_documents`, `kb_chunks`, `digitalised_docs` |
| Workflows | `workflows`, `workflow_runs`, `scheduler_lock` |
| Security | `roe_scopes`, `audit_chain`, `security_audit_logs` |
| Voice & biometrics | `voice_profiles`, `voice_clones`, `voice_challenges`, `voice_audit_logs`, `face_challenges`, `face_profiles`, `auth_audit_logs` |
| Evaluation | `eval_suites`, `eval_runs` |
| Agent swarm | `swarm_missions` |

- **Model Lab persistence:** suites and runs (per-case results, pass rate, latency, tokens, estimated cost, status, redacted outputs) are stored in `eval_suites` / `eval_runs`.
- **Swarm persistence:** each mission (goal, selected agents, per-agent tool runs, grouped report) is stored in `swarm_missions`.
- **Voice clone persistence:** each clone (name, register, language, estimated F0, base voice, pitch tag, engine, optional ElevenLabs voice ID, demo filename, duration) is stored in `voice_clones` (created lazily on first use).
- **Prompt cache:** in-memory prefix cache (`src/lib/prompt-cache.ts`, 5-minute TTL, not Redis); stats exposed at `/api/stats/prompt-cache` and in `/api/health/ready` / `/api/telemetry`.
- **Privacy:** local database only; external AI providers receive prompt context/tool outputs as described in [`SECURITY.md`](SECURITY.md).

---

## 5. AI / LLM Stack

### Provider resolution

`resolveAiEndpoints()` in `src/lib/llm.ts` builds an ordered list of OpenAI-compatible endpoints from environment configuration:

| Provider key | Default base URL | Default model | Credentials |
|---|---|---|---|
| `glm` | `OPENAI_BASE_URL` or `https://api.z.ai/api/paas/v4` | `GLM_MODEL` (default `glm-4.6`) | `GLM_API_KEY` / `OPENAI_API_KEY` |
| `groq` | `https://api.groq.com/openai/v1` | `GROQ_MODEL` (default `openai/gpt-oss-120b`) | `GROQ_API_KEY` |
| `nvidia` | `NVIDIA_BASE_URL` or `https://integrate.api.nvidia.com/v1` | `NVIDIA_MODEL` (default `nvidia/nemotron-3.5-lightning-30b-a3b`) | `NVIDIA_API_KEY` / `NVIDIA_NIM_API_KEY` |
| `anthropic` | `ANTHROPIC_BASE_URL` or `https://api.anthropic.com` (auto `/v1`) | `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`) | `ANTHROPIC_API_KEY` / `ANTHROPIC_AUTH_TOKEN` |
| `ollama` | `OLLAMA_BASE_URL` (default `http://127.0.0.1:11434/v1`) | `OLLAMA_SECURITY_MODEL` (default `ultron-v2`) | none (local) |
| `openai` | `https://api.openai.com/v1` | `gpt-4o-mini` | `OPENAI_API_KEY` |
| `gemini` | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.5-flash` | `GEMINI_API_KEY` / `GOOGLE_API_KEY` |
| `openrouter` | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` | `OPENROUTER_API_KEY` |

Additional GLM variants: `GLM_FAST_MODEL` (`glm-4.6-air`), `GLM_VISION_MODEL` (`glm-4.5v`).

### Agent core

- **Streaming chat loop** (`src/lib/llm.ts`): SSE plan + tool iterations, tool execution, citations, failover across configured endpoints.
- **Deterministic instant commands** (`src/lib/instant-commands.ts`): fast-path handling for calculations, time, memory, etc., before invoking a model.
- **Personas / specialist modes** (`src/lib/persona.ts`): 10 modes — `general`, `developer`, `researcher`, `aiml`, `projects`, `security`, `pentest`, `monitoring`, `forensics`, `ethicalhacking` — with EN/HI persona support and retrieved-data fencing.
- **Prompt caching helpers** (`src/lib/prompt-cache.ts`): prefix reuse and cache stats (`/api/stats/prompt-cache`).
- **Memory + RAG** (`memory-extract.ts`, `rag.ts`): saved memory, global memory, KB retrieval with citations, optional web search enrichment, retrieval fencing against prompt injection.
- **Custom tool expressions** (`safe-expr.ts`): allow-listed parser/evaluator — no `eval` or `new Function`.
- **MCP bridge & Tool SDK** (`mcp.ts`, `tool-sdk.ts`).

### Model Lab

- Eval suites with up to 30 cases and deterministic assertions: `contains`, `exact`, `regex`, `none`, plus `mustNotContain`.
- Multi-provider runs using direct OpenAI-compatible `/chat/completions` calls (no tool loop).
- **20 s per-call timeout**, overall run timeout (`MODEL_LAB_RUN_TIMEOUT_MS`, default 180 s), always `max_tokens`-capped.
- **Worst-case USD budget check before each call**; runs stop with status `budget_exceeded` and retain partial results. Other statuses: `completed`, `failed`.
- Outputs/errors redacted before storage; metrics: pass rate, latency, tokens, estimated cost.
- Run comparison by stable case IDs (`improved` / `regressed` / `unchanged` / `added` / `removed`).
- Exports: Markdown and JSON.
- Chat tools: `eval_list_suites` (Tier 0), `eval_run_suite` (Tier 1, gated by verified session), `eval_compare_runs` (Tier 0).

### Agent Swarm & Arsenal (Dhiyami port)

- **50 specialist agents in 11 domain groups** (`src/lib/agent-catalog.ts`): 30 cyber security, 17 AI/ML, 3 core. System prompts are not exposed by the catalog API.
- **Deterministic grouped swarm engine** (`src/lib/swarm.ts`): bounded 5-worker pool, up to 3 attempts / 2 successful tool runs per agent, real local tool execution (161 arsenal tools, inline helpers, aliased core tools), honest skipped/failed reporting, grouped Markdown report export. **No cloud LLM planner** is invoked.
- **161 Cyber/AI-ML arsenal tools** (`scripts/arsenal/cyber_arsenal_pack.py`, `aiml_arsenal_pack.py`, `bridge.py`, generated `src/lib/arsenal-data.ts`): deterministic, read-only, stdlib-only Python 3, no network; file scanners restricted to `AURA_WORKSPACE_ROOT`. Tier 0, `$0`, REAL badge. Regenerate with `node scripts/arsenal/generate-catalog.mjs`.
- **Tools view:** 250 ms debounced search, All/Core/Cyber arsenal/AI-ML arsenal filters, 24-per-page pagination.

---

## 6. Voice & Speech Stack

| Stage | Technology | Behaviour |
|---|---|---|
| Server TTS | `espeak-ng` / `espeak` (WAV), optional Groq Orpheus (MP3), optional Internet Neural Voices | `POST /api/tts`. `AURA_TTS_PROVIDER=auto` prefers local espeak; uses Orpheus only if `GROQ_TTS_MODEL` is configured and available. `local`, `groq`, `browser` modes override. A selected `voiceId` routes to Edge (`edge-tts` Python package/CLI, network), ElevenLabs (`ELEVENLABS_API_KEY`), or OpenAI TTS (`OPENAI_API_KEY` / `OPENAI_TTS_API_KEY`); unconfigured providers return an explicit 503 reason and the client falls back to browser speech. |
| Internet voice catalog | `src/lib/voice-catalog.ts`, `GET /api/voice/catalog` | 17 curated voices (11 Edge, 3 ElevenLabs, 3 OpenAI) with per-provider `available` / `requirement` flags; selected in Voice & Vault. |
| Voice demo cloning | `src/lib/voice-clone.ts`, `GET/POST/DELETE /api/voice/clone` | Upload a voice demo (multipart, ≤ 15 MB, WAV parsed directly or decoded with `ffmpeg`); normalized-autocorrelation F0 estimate selects register, language and a curated neural base voice with a pitch tag (`acoustic-neural-twin`), or creates an ElevenLabs instant clone when `ELEVENLABS_API_KEY` is set (`elevenlabs-instant`). Demo audio is stored server-side (`0600`), listed/deletable, and activated via `voiceId=clone:<id>` in `/api/tts` (base Edge/ElevenLabs voice, pitch-matched). The local acoustic twin is an honest pitch/register approximation, **not** a trained neural voice model. |
| Client playback | `client-tts.ts` (`Audio` / `speechSynthesis`) | Plays returned audio; falls back to browser Web Speech when the server returns 503/unavailable. `stopAllSpeech()` halts playback. |
| Server STT | Groq Whisper (`whisper-large-v3-turbo`, fallback `whisper-large-v3`) | `POST /api/voice/stt` when `GROQ_API_KEY` is configured; returns 503 otherwise (no fabricated transcript). |
| Live input | Browser Web Speech API / `MediaRecorder` + Web Audio RMS silence detection | `VoiceView.tsx` automatically falls back from browser Web Speech API to `MediaRecorder` → `POST /api/voice/stt` (Groq Whisper) when Web Speech is unavailable or returns a `network` error. |
| Streaming ASR | `/api/voice/asr/ws` | `501` placeholder — intentionally unimplemented. |
| Offline speech models | None bundled | No offline Whisper / Piper weights in the repo. |

**Redaction:** TTS input passes through the redaction policy before synthesis; raw audio is not stored as recordings.

---

## 7. Vision, Biometrics & Gesture Stack

### MediaPipe (local assets)

- Package: `@mediapipe/tasks-vision` 1.5.0.
- Vendored assets (no CDN): `public/mediapipe/wasm/vision_wasm_internal.*` and `public/models/hand_landmarker.task`, `public/models/face_landmarker.task`.
- Loader: `src/lib/mediapipe-client.ts` (uses CPU XNNPACK delegate by default with GPU fallback; `GestureRuntimeProvider.tsx` downscales video frames to a `320×240` offscreen canvas).

### Voiceprint (prototype)

- Server-side extraction from real audio only (`src/lib/voiceprint.ts`); raw client feature payloads are rejected.
- Feature vector: **32-D spectral embedding** (12 MFCC means + 12 MFCC stds + spectral shape stats) + **64-pt RMS rhythm envelope** + duration.
- Score blend: `0.70 × spectral cosine + 0.22 × envelope cosine + 0.08 × duration fit`, with flat/synthetic-tone penalty.
- Bands: **PASS ≥ 0.72**, **REVIEW ≥ 0.60**.
- Enrollment requires explicit consent; verification uses a single-use 3-word challenge (60 s TTL); when `GROQ_API_KEY` is configured, Whisper transcription must match the challenge phrase.
- **Not forensic-grade**; production direction is ECAPA-TDNN + AASIST (see §13).

### Face descriptor & liveness

- 40-D descriptor derived from MediaPipe face landmarks (`src/lib/face-descriptor.ts`); stored server-side.
- Challenges: single-use random action — **blink**, **smile**, or **open mouth** (60 s TTL).
- Verification requires **6–60 frames spanning ≥ 400 ms**, geometry consistency, detected action, and descriptor **cosine ≥ 0.68**. Single-frame attempts rejected.
- Reference thumbnail stored for display only; not used for matching.

### Sessions

- Issued only by `POST /api/auth-gate` (`verify-face`) or `POST /api/voice-profiles/verify`.
- Stored in SQLite `sessions` with 15-minute TTL and server-side factors (`voiceVerified`, `faceVerified`).
- Clients send only `x-auth-session`; factor headers are ignored; retired `create-session`/`unlock` return `403`.
- Policy modes: `voice-or-face`, `strict-mfa`, `face-only`, `voice-only`, `disabled`.

### Gesture engine

- **39 gestures** defined in `src/lib/gesture-config.ts` (`single_hand` / `both_hands`), each with a name, description, allow-listed command, enabled flag, and confidence threshold.
- **Allow-listed command dispatcher** (`GESTURE_COMMANDS`): cursor, click, drag/drop, zoom, scroll, editing keys, media/volume, window actions, AURA/system actions (`screenshot`, `toggle_listen`, `show_processes`, `toggle_nodes`, `emergency_stop`, …). No raw shell commands from gestures.
- Engine (`src/lib/gesture-engine.ts`): landmark classification, smoothing/coalescing, drag/click state machine, press/release safety.
- **Clap detector** (`src/lib/clap-detector.ts`): adaptive noise floor (0.014), threshold `max(0.055, floor × 3 + 0.04)`, double-clap window 170–560 ms, single debounce 610 ms.
- Runtime provider (`src/components/GestureRuntimeProvider.tsx`): background camera/tracking across views; browser timer throttling limits tracking when minimized.

### OS / pointer automation

- Pointer backends: persistent **Sway IPC** Unix-socket client (`src/lib/sway-ipc.ts`, framed i3-ipc protocol, request timeouts) → `swaymsg` → `xdotool` fallback; capability detection reports what's available.
- Desktop commands (`src/lib/desktop.ts`): `wtype`, `swaymsg`, `xdotool`, `grim`/ImageMagick `import`, `wl-copy`/`wl-paste`, `playerctl`, `wpctl`/`pactl`/`amixer`, `brightnessctl`, `gtk-launch`/`xdg-open`.
- Linux/Wayland-focused; degrades gracefully with explicit capability reporting when binaries are missing.

---

## 8. Security Stack

| Control | Implementation |
|---|---|
| Session gate | `src/middleware.ts` + `src/lib/auth-gate.ts` + SQLite `sessions` |
| Protected routes | `POST /api/tools/run`, `POST /api/model-lab/runs`, non-GET `/api/gesture`, `POST /api/workflows/run`, `POST /api/agents/swarm`, `POST /api/mcp`, `POST /api/tools/sdk`, non-GET `/api/security/*` |
| Tool tiers | 252 descriptors: Tier 0 = 213 (52 core read/info + 161 local arsenal), Tier 1 = 31 (confirm once, session required for execution surfaces), Tier 2 = 8 (confirm every time); only the 91 core tools are sent to the chat model |
| ROE gating | `requireScope` in `src/lib/security/*`; fail-closed `ROE_REFUSAL`; scopes in `roe_scopes` |
| Redaction | `src/lib/policy.ts` — keys, tokens, JWTs, bearer tokens, cloud keys, OTPs, Luhn-valid cards, labelled secrets, configured env secrets |
| Prompt-injection defence | Fenced retrieved data with provenance; tool plans restricted to registered tools |
| Safe expression sandbox | `src/lib/safe-expr.ts` — allow-listed parser, no `eval`/`new Function` |
| Custom tool safety | Shell tools auto-promote to Tier 2; HTTP tools validate schemes |
| Audit | `audit_chain`, `security_audit_logs`, `action_receipts`, `tool_calls`, `voice_audit_logs` |
| Transport headers | Security headers in `next.config.ts`; loopback-only server spawn for Electron |
| Secrets | `.env.local` gitignored; stripped from Electron packages; keys never sent to client |
| Honest labelling | Security connectors and tools mark **REAL** vs **SIMULATED** execution; swarm bindings without a local executor are reported as skipped/unavailable, never fabricated |

Full policy: [`SECURITY.md`](SECURITY.md).

---

## 9. Desktop, Container & CI Stack

### Desktop (Electron)

| Piece | Technology |
|---|---|
| Shell | Electron 28.3.3 |
| Packaging | electron-forge 8.1.2 (`deb`, `dmg`, `squirrel` makers), `@electron/fuses` 1.8.0 |
| Main/preload bundling | esbuild via `scripts/build-electron.mjs` → `dist-electron/main.js`, `preload.js` |
| Server | Next.js `standalone` output spawned on a free loopback port using host Node (`AURA_NODE_BIN` override) |
| Database | under Electron `userData` |
| Dev orchestration | `concurrently` 9.2.5 + `wait-on` 8.0.5 |
| Desktop features | Tray, global shortcuts/wake word, capture modules in `electron/` (`wake-word.ts`, `audio-capture.ts`, `screen-capture.ts`, `ipc-handlers.ts`, `tray.ts`) |
| Packaging prep | `scripts/prepare-desktop.mjs` copies static/public assets and excludes env/data files |

> Installer creation (`electron-forge make`) and end-to-end Electron launch were not verified because the Electron binary download was unavailable in the build environment. The Next standalone output and esbuild bundle are verified.

### Docker

- Multi-stage `Dockerfile` on `node:22-alpine`:
  1. `deps` — `npm ci --legacy-peer-deps`
  2. `builder` — `npm run build` (Next standalone)
  3. `runner` — copies `.next/standalone`, `.next/static`, `public`; runs as unprivileged `node` user; `AURA_DB_PATH=/app/data/aura.db`; exposes port 3000
- `docker-compose.yml` mounts a named volume for `/app/data`.
- `next.config.ts` sets `output: 'standalone'` and excludes docs, tests, PDFs, electron sources, and local data from output file tracing.

### CI — GitHub Actions (`.github/workflows/benchmark.yml`)

Jobs on Node 22 with npm cache and `npm ci --legacy-peer-deps`:

1. **Lint & Typecheck** — `npm run typecheck`, `npm run lint`
2. **Unit Tests** — `npm run test`
3. **Benchmark Smoke** — `npm run bench:smoke` (PR gate, uploads artifacts)
4. **Benchmark Full** — `npm run bench:full` on pushes to `main`
5. **Build** — `npm run build` (uploads `.next/` artifact)
6. **Docker Build** — builds and saves the image on `main`

---

## 10. Quality, Testing & Observability

| Tool | Version | Purpose |
|---|---|---|
| Vitest | 2.1.9 | Unit/integration tests (`tests/**/*.test.{ts,tsx}`, Node environment) |
| ESLint | 10.17.0 + `eslint-config-next` 16.5.3 | Flat config; 0 errors / 161 warnings |
| TypeScript | 5.9.3 (`strict`) | `tsc --noEmit` clean |
| Benchmark harness | `scripts/benchmark.ts` (via `tsx`) | 40 scenarios: smoke 13 + full 27; proofs in `benchmark-results/` |
| Python utilities | Python 3 | `cost_model.py`, `eval_harness.py`, `generate-portfolio-mockups.py` |
| Optional telemetry | OpenTelemetry JS packages (API, SDK node/metrics/trace, auto-instrumentations, Jaeger/Prometheus exporters, semantic conventions), `@sentry/nextjs` 7.120.4, `@sentry/electron` 5.12.0 | Present in dependencies; dev logs show OpenTelemetry initialization with console exporter; no external telemetry required |

**Test coverage focus:** IPC framing against a real temp Unix socket server, pointer backends/fallbacks, auth bypass attempts, ROE refusals, filesystem path safety, custom tools, workflows, LLM failover, Model Lab, voiceprint/face liveness, gesture config/engine/visuals, clap detection, agent loop + 40-scenario benchmark, 50-agent swarm + 161-tool arsenal, Internet Neural Voice catalog, voice demo cloning, companion/persona behavior switching, and live/ready/telemetry health probes.

Other packages present in `package.json` but not central to the active personal flow: `@tensorflow/tfjs-node`, `onnxruntime-node`, `microphone-stream`, `node-record-lpcm16` (retained from earlier/desktop capture experiments). They are not required for the core local-first flow.

---

## 11. Dependency Inventory (Installed Versions)

### Runtime dependencies

| Package | Installed | Used for |
|---|---|---|
| `next` | 16.5.3 | App Router, route handlers, standalone output |
| `react`, `react-dom` | 19.3.1 | UI |
| `react-markdown`, `remark-gfm` | 10.1.0 / 4.0.1 | Markdown + GFM rendering |
| `lucide-react` | 0.469.0 | Icons |
| `@mediapipe/tasks-vision` | 1.5.0 | Hand/face landmark tracking (local WASM/models) |
| `@opentelemetry/*` | 0.53–1.45 range | Optional observability |
| `@sentry/nextjs`, `@sentry/electron` | 7.120.4 / 5.12.0 | Optional error reporting |
| `@tensorflow/tfjs-node`, `onnxruntime-node` | 4.22.0 / 1.31.1 | Optional ML runtime packages |
| `microphone-stream`, `node-record-lpcm16` | 6.0.1 / 1.0.1 | Client audio capture helpers |

### Dev dependencies

| Package | Installed | Used for |
|---|---|---|
| `typescript` | 5.9.3 | Type checking |
| `tailwindcss`, `@tailwindcss/postcss` | 4.3.5 | Styling pipeline |
| `eslint`, `eslint-config-next` | 10.17.0 / 16.5.3 | Lint |
| `vitest` | 2.1.9 | Tests |
| `electron` | 28.3.3 | Desktop shell |
| `@electron-forge/*`, `@electron/fuses` | 8.1.2 / 1.8.0 | Packaging/makers/fuses |
| `concurrently`, `wait-on` | 9.2.5 / 8.0.5 | Electron dev orchestration |
| `electron-squirrel-startup` | 1.0.1 | Windows installer startup handling |
| `@types/node`, `@types/react`, `@types/react-dom` | 22.20.8 / 19.3.4 / 19.3.0 | Type definitions |

### Optional system binaries (graceful degradation)

`espeak-ng` / `espeak` (TTS), `ffmpeg` / `arecord` / `aplay` (audio), `wtype`, `swaymsg` (Wayland), `xdotool` (X11), `grim` / ImageMagick `import` (screenshots), `wl-copy` / `wl-paste` (clipboard), `playerctl`, `wpctl` / `pactl` / `amixer`, `brightnessctl`, `gtk-launch` / `xdg-open`. Optional helper: `rsvg-convert` for regenerating portfolio mockups.

---

## 12. Design Decisions & Trade-offs

| Decision | Why | Trade-off |
|---|---|---|
| **Single Next.js app for UI + API** | One process to run, package (standalone/Electron/Docker) and reason about | Route handlers share process with UI; not split for independent scaling |
| **`node:sqlite` instead of ORM / native addon** | Zero native build toolchain; works on Node 22.5+; simple local file | Manual SQL/schema code; requires modern Node |
| **OpenAI-compatible HTTP instead of provider SDKs** | One protocol covers 8 providers; easy local Ollama; failover | Provider-specific features (tools formats, native APIs) need adapters |
| **Server-side biometric extraction + challenge sessions** | Browser cannot fake "unlocked"; fresh challenges prevent replay | Prototype voiceprint accuracy; face liveness depends on browser quality |
| **Tiered tools + confirmations + ROE gate** | Safe autonomy: read-only runs freely, risky actions require human + session | Some friction for power users |
| **Graceful OS/speech degradation** | Works on varied Linux setups; never claims unavailable capability | Some features unavailable without system binaries/camera |
| **Local-first SQLite only** | Privacy, offline-capable, no signup/cloud storage | No built-in multi-device sync or team collaboration |
| **Safe expression parser (no `eval`)** | Custom tools cannot execute arbitrary code | Limited to allow-listed template operations |
| **Standalone + esbuild Electron spawn** | Reuses the verified Next server instead of rewriting APIs | Larger desktop bundle; Node runtime needed |
| **Model Lab budget check before each call** | Hard cap prevents runaway API spend | Conservative worst-case estimate may stop early |
| **REAL vs SIMULATED labels** | Never misrepresent security tool output | Some connectors stay simulated until credentials/scope are configured |

---

## 13. Reference Production Blueprint (NOT implemented)

The proposal PDFs describe a future multi-region SaaS architecture. None of the following is implemented in this repository — it is recorded to separate aspiration from reality:

- PostgreSQL 16 + pgvector, Redis 7, Kubernetes, multi-replica orchestration
- Python FastAPI + LangGraph orchestrator service
- Hosted GLM-4.6 / GLM-4.5V / GLM-ASR multi-region gateway, managed key vault
- React Native mobile client, Home Assistant/MQTT integrations
- Neural voice cloning (XTTS-v2 / F5-TTS / OpenVoice)
- SpeechBrain ECAPA-TDNN + AASIST anti-spoofing models
- Multi-tenant authentication, billing/subscriptions, team workspaces

This build deliberately stays single-user and local-first, with explicit placeholders and browser fallbacks instead of simulated cloud services.

---

## 14. Version & Upgrade Notes

- **Engine:** `node >= 22.5.0` is mandatory for `node:sqlite`.
- **Install:** always use `npm install --legacy-peer-deps` (and `npm ci --legacy-peer-deps` in CI/Docker).
- **Next.js 16:** dev uses Turbopack. If the dev server crashes with a Turbopack task panic, clear `.next` (`rm -rf .next`) and restart. Next.js warns that the `middleware.ts` convention is deprecated in favour of `proxy.ts`; migration is pending.
- **TypeScript:** `package.json` specifies `^5.7.2`; lockfile installs `5.9.3`.
- **Next.js:** `package.json` specifies `^16.0.0`; lockfile installs `16.5.3`.
- **Optional binaries:** installed OS capabilities can be checked at runtime; missing binaries cause explicit fallbacks, not crashes.
- **License:** no `LICENSE` file yet (personal project). Add one before public distribution.

---

*See [`README.md`](README.md) for setup and usage, and [`ARCHITECTURE.md`](ARCHITECTURE.md) / [`SECURITY.md`](SECURITY.md) for runtime and security details.*
