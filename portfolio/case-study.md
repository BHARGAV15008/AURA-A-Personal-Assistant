# AURA — Autonomous Universal Reasoning Assistant

**Portfolio case study** · Bhargav Jani · https://github.com/BHARGAV15008 · [Demo Video URL] · https://github.com/BHARGAV15008/AURA-A-Personal-Assistant

---

## One-liner

A local-first, single-user AI assistant with streaming chat, real OS control, biometric voice + face unlock, gesture control, and a built-in LLM evaluation workbench — built end-to-end in TypeScript with Next.js, SQLite, and Electron.

## At a glance

| | |
|---|---|
| **Role** | Solo engineer — architecture, backend, frontend, security model, testing, packaging, docs |
| **Timeline** | [start month] – [end month] |
| **Stack** | Next.js 16 (App Router), React 19, TypeScript 5 (strict), Tailwind CSS 4, SQLite (`node:sqlite`), Electron 28, MediaPipe Tasks Vision, Python 3 stdlib (arsenal bridge), Vitest, ESLint 10, Docker |
| **Surfaces** | 68 API routes · 14 app views · 252 built-in tool descriptors (91 core Tier 0/1/2 + 161 Cyber/AI-ML arsenal) · 50-agent grouped swarm (11 groups) · 10 specialist agent modes · 39 configurable gestures |
| **Quality** | 28 Vitest files / 140 tests passing · 40/40 benchmark scenarios · `tsc --noEmit` clean · ESLint 0 errors · production build + Electron bundle verified |
| **Status** | Working personal build; documented limitations and roadmap included |

> Illustrative UI mockups live in `portfolio/screenshots/` and are labelled as such on the portfolio page. Replace them with real captures using `portfolio/screenshots/README.md` when available.

---

## The problem

Personal AI assistants in 2026 mostly fall into two camps:

1. **Cloud SaaS assistants** — polished, but your conversations, files, screen context, and voice recordings live on someone else's server, and they can't safely act on your desktop.
2. **DIY LLM scripts** — powerful models, but no consistent tool loop, no security boundary between "read-only info" and "actually run this on my machine", no evaluation workflow, and no audit trail.

I wanted a single-user assistant that lives on my machine, can actually control my OS, speaks and listens for real, verifies that it's *me* asking before side-effecting actions, and lets me measure whether a model or prompt change actually improved quality before I trust it.

AURA is the answer I built — end to end, with security and evaluation treated as first-class features rather than afterthoughts.

---

## What I built

### 1. Agent core and tool system
- Streaming SSE chat with a multi-iteration tool loop, deterministic instant-command fast path (time, math, volume, media, lock, screenshots), and markdown + GFM rendering.
- **252 built-in tool descriptors** classified into three tiers:
  - **Tier 0** — 213 read/info (52 core + 161 local Cyber/AI-ML arsenal tools), no confirmation.
  - **Tier 1** — 31 confirm once, session required for execution surfaces.
  - **Tier 2** — 8 confirm every time.
- Only the **91 core chat tools** are sent to the chat model; the 161 arsenal tools are available to the swarm, Tools view, `/api/tools/run` and MCP. Tools view has 250 ms debounced search, family filters, and 24-per-page pagination.
- 10 specialist agent modes (`general`, `developer`, `researcher`, `aiml`, `projects`, `security`, `pentest`, `monitoring`, `forensics`, `ethicalhacking`) with deterministic plan routing and persona variants for English/Hindi.
- Saved memory, global memory, knowledge base (RAG), and a combined memory → web → AI pipeline.
- Custom tools: declarative templates evaluated by a strict allow-listed expression parser (no `eval`, no `new Function`, no member access), HTTP tools with scheme enforcement and `{{env:VAR}}` substitution, and shell tools that auto-escalate to Tier 2.
- Workflow engine: validate, schedule (`every:30m`, ISO timestamps), render `{{input.x}}` / `{{steps.id.data...}}` templates including array indexes, run tool/agent steps, record runs, notify on completion.

### 2. Agent swarm and Cyber/AI-ML arsenal
- **50 specialist agents in 11 domain groups** (30 cyber security, 17 AI/ML, 3 core) exposed by `GET /api/agents/catalog` (system prompts not exposed) and run through `GET/POST /api/agents/swarm` (`POST` gated by `x-auth-session`) with JSON/Markdown export via `/api/agents/swarm/:id?format=md`.
- **Deterministic grouped swarm engine**: a bounded 5-worker pool executes each selected agent's real local tool bindings (up to 3 attempts / 2 successful runs per agent) against the arsenal packs, inline helpers (JWT/CVSS/subnet/PII/prompt-injection/password/hash analysis), or aliased core tools. Unmapped or failed bindings are reported honestly as skipped/failed. **No cloud LLM planner is called** — it is a deterministic local executor, not an LLM-orchestrated swarm.
- **161 local arsenal tools** (105 cyber, 56 AI/ML) ported from Dhiyami as stdlib-only Python 3 packs behind a JSON bridge (`scripts/arsenal/bridge.py`): deterministic, read-only, no network, Tier 0, `$0`, REAL-badged; file scanners are confined to `AURA_WORKSPACE_ROOT`. Docker installs `python3` and copies the packs; Electron ships the packs as an extra resource and uses host Python 3.
- Mission history and grouped reports persist in SQLite (`swarm_missions`); the UI panel lives in **Agents & Tasks**.

### 3. Voice and biometric gate
The security boundary I'm most proud of:

- **Voice enrollment + verification** from *real audio*: the server extracts a 32-D spectral embedding and 64-point RMS envelope, scores it against the enrolled profile (PASS ≥ 0.72, REVIEW ≥ 0.60), penalises flat/synthetic tones, and — when `GROQ_API_KEY` is set — requires a spoken 3-word challenge transcribed by Whisper to match.
- **Face liveness** across a multi-frame capture: MediaPipe 468/478-point landmarks reduce to a 40-D descriptor server-side; the server issues a random liveness challenge (blink / smile / open-mouth) and validates temporal span (≥ 400 ms, 6–60 frames), geometry consistency, the requested action, and descriptor cosine similarity (≥ 0.68). Single-frame submissions are rejected.
- **Sessions are server-issued only**: `/api/auth-gate` `verify-face` and `/api/voice-profiles/verify` return an `x-auth-session` token persisted in SQLite with a 15-minute TTL. Client-asserted `x-auth-voice` / `x-auth-face` headers are ignored; `create-session` and `unlock` calls are rejected with 403.
- **Middleware gate** protecting `POST /api/tools/run`, `POST /api/model-lab/runs`, non-GET `/api/gesture`, `POST /api/workflows/run`, `POST /api/mcp`, `POST /api/tools/sdk`, and non-GET `/api/security/*`. Chat stays open, but Tier 1+ tool calls require a verified session.

### 4. Real OS control and computer vision
- Desktop control through native Linux tools: `wtype`, `swaymsg` / persistent Sway IPC, `xdotool`, `grim`, `wl-copy`, `playerctl`, `wpctl`/`pactl`/`amixer`, `brightnessctl` — each capability-detected with explicit fallbacks.
- **Pointer backend** with a persistent Unix-socket Sway IPC client speaking the framed `i3-ipc` protocol (length-prefixed JSON, request timeouts), falling back to `swaymsg` then `xdotool`, with move/click/drag/scroll/press/release-all semantics and a safety release-all on session changes.
- **Gesture Control**: vendored MediaPipe hand/face models (no CDN), 39 configurable gestures with symbols and animated demos, a background runtime that keeps tracking across view changes, remappable commands, and adaptive RMS double-clap detection (`src/lib/clap-detector.ts`) where two claps in 170–560 ms toggle the process panel and 3D graph nodes.

### 5. Model Lab — evaluation workbench
LLM features are easy to ship and hard to trust, so Model Lab is built into the product:

- Eval suites with a shared system prompt and up to 30 cases, deterministic assertions (`contains`, `exact`, `regex`, `none`, `mustNotContain`, optional case sensitivity, per-case token caps).
- Runs across configured OpenAI-compatible providers (Groq, NVIDIA, Anthropic-compatible gateway, GLM, OpenAI, Gemini, OpenRouter, Ollama) — up to 5 targets per run.
- Conservative **USD budget cap** checked worst-case *before* each provider call; runs stop with `budget_exceeded` and keep partial results. 20 s per-call timeout plus an overall run timeout (default 180 s).
- Persists redacted outputs/errors, latency, token usage, estimated cost, pass rate, per-case results; run-to-run regression compare (`improved` / `regressed` / `unchanged` / `added` / `removed`); Markdown and JSON export.
- Available in the UI and as chat tools (`eval_list_suites`, `eval_run_suite`, `eval_compare_runs`).

### 6. Security workbench
- **Rules-of-Engagement gate**: target-touching tools call `requireScope` and fail closed with `ROE_REFUSAL` when no scope covers the target.
- **30 professional core system/network/security/research tools** plus the 161 local arsenal tools, with **REAL / SIMULATED** badges so the operator always knows what actually executed.
- Offline crypto lab (hashes, JWT decoding, URL/IP checks, XOR, encodings), audit chain, and action receipts.
- Redaction of assistant output, tool results, clipboard reads, instant replies, and stored eval output.

### 7. Visualisation, packaging, and quality
- **3D Big Bang System Universe**: hollow faceted hexagonal stargate core with counter-rotating gate arcs and a pulsar beam, concentric tilted orbit lanes carrying category markers, hex-framed software icon portals, CPU-metered running-process satellites restricted to `ps` state `R`, and outer activity comets, linked by curved impact-colored filaments with plasma packets. Unrestricted 360° rotate, free pan/move, 0.35x–4.0x zoom, Universe/Top/Side/Front/Iso presets, peak-zoom Needs/Pros/Cons cards, spawn waves, Simulate Stop cascade, fullscreen, and gesture bridges (`aura:zoom`, `aura:graph:toggle-process-nodes`) — custom canvas engine (`universe3d.ts`), no Three.js dependency.
- **Interactive architecture & flows**: a selectable 5-layer AURA architecture diagram plus 5 "How It Works" pipelines (voice/biometrics, Big Bang 3D universe, hybrid memory + RAG, digitalisation/entropy, ROE + audit chain) that deep-link into the live views, alongside live telemetry gauges, latency histogram, tier breakdown, and an ROE attack-surface topology.
- **3D view** and 14 sidebar views, command palette, settings persistence, task scheduler with notifications, digitalisation scanner.
- **Electron desktop packaging**: Next.js `standalone` server bundled and spawned on a free loopback port, esbuild-bundled main/preload, asset staging script that strips `.env*`/`data/`, Forge configuration (installers not generated in the build environment — documented); `scripts/arsenal` is shipped as an extra resource.
- **Docker**: multi-stage image running as an unprivileged user with a persistent SQLite volume; installs `python3` and copies the arsenal packs.
- **Testing**: 28 Vitest files / 140 tests, including a 40-scenario agent benchmark covering time, math, memory, tools, RAG, security ROE refusals, manners, modes, and EN/HI, plus tests for the 161-tool arsenal pack, swarm catalog/engine/routes, Internet Neural Voice catalog, voice demo cloning, companion/persona behavior switching, and live/ready/telemetry health probes.

---

## Architecture

```
Browser (Next.js App Router, React 19)
  ├─ Views / 3D graph / Gesture runtime (MediaPipe, local models)
  ├─ Client auth helper (x-auth-session only)
  └─ SSE chat client
        │
Next.js API routes (65)
  ├─ Chat / instant commands ──► Agent loop (src/lib/llm.ts)
  │       ├─ local deterministic routing
  │       ├─ provider failover via resolveAiEndpoints()
  │       └─ tool loop (src/lib/tools.ts, 91 core tools, tiers 0/1/2)
  ├─ Agent swarm (50 agents · 11 groups · deterministic local tools) ──► 161 arsenal tools (Python 3 bridge)
  ├─ Middleware gate (x-auth-session → SQLite session factors)
  ├─ Auth gate (voiceprint / face liveness) ──► server-issued sessions
  ├─ Voice (espeak/Groq Orpheus TTS, optional Internet Neural Voices, Groq Whisper STT)
  ├─ Model Lab (suites/runs/compare/export) ──► SQLite
  ├─ Workflows / Custom tools / MCP / Tool SDK
  ├─ Security (ROE scopes, connectors, crypto lab, audit)
  └─ OS control (desktop.ts, pointer.ts, sway-ipc.ts)
        │
SQLite (node:sqlite) · env-configured providers · native OS binaries
        │
Electron shell (standalone server spawn) / Docker image
```

Detailed diagrams already exist at the repository root: `01_system_architecture.png`, `02_voice_pipeline.png`, `03_agent_loop.png`, `04_rag_flow.png`, `05_deployment_topology.png`, `06_voice_identity.png`, `07_security_copilot.png`. Copy them into your portfolio assets if useful.

---

## Three hard problems and how I solved them

### 1. Making the biometric gate actually mean something
**Problem:** an "unlock" screen is security theatre if the browser can just POST `{ unlocked: true }` or send precomputed feature vectors.

**Solution:** every trust decision moved server-side. Enrollment accepts only real audio (voice) or validated landmark frames (face) and derives features on the server; verification uses a fresh single-use challenge (3-word spoken phrase + TTL for voice; random liveness action + multi-frame temporal checks for face); passing issues an opaque session row in SQLite. Middleware validates `x-auth-session`; the old client-asserted headers and session-creation endpoints are ignored/rejected. I wrote tests for the bypass attempts (`tests/auth-gate-hardening.test.ts`, `tests/voiceprint.test.ts`).

**Trade-off I'm honest about:** the voiceprint scoring is a prototype signal-processing model tuned for convenience, not forensic identity; production would need ECAPA-TDNN embeddings plus anti-spoofing. That's stated in the README.

### 2. Reliable OS control without a fragile dependency
**Problem:** Linux desktops vary wildly (Wayland/Sway/X11); a hard dependency on one tool makes the whole feature dead on other machines.

**Solution:** a capability-probing pointer layer with three backends (Sway IPC → `swaymsg` → `xdotool`), explicit `notes` explaining what's available, timeouts on every socket request, a reconnect-safe IPC client, and safe release-all semantics. I tested the framed Unix-socket protocol against a real temp socket server and the fallbacks with fake binaries on a temporary `PATH`.

### 3. Evaluation you can trust before spending money
**Problem:** model comparisons are misleading if you don't control prompts, timeouts, and cost — and one runaway run can burn an API budget.

**Solution:** Model Lab checks a conservative worst-case USD cost *before* each call, always sends `max_tokens`, enforces per-call and overall timeouts, distinguishes `finish_reason: "length"` truncation from an empty answer, and redacts stored output. Runs persist partial results with an explicit `budget_exceeded` status, and compare mode uses stable case IDs.

---

## Results and verification

Measured locally before packaging this case study:

| Check | Result |
|---|---|
| `npm run test` | 28 files / 140 tests passing |
| 40-scenario benchmark | 40/40 passed (smoke + full) |
| `npm run typecheck` | clean |
| `npm run lint` | 0 errors (160 non-blocking warnings in legacy surfaces) |
| `next build` | clean standalone output |
| Electron bundle | `main.js` + `preload.js` built with esbuild |
| Custom tools | 11 seeded templates + user CRUD, Tier enforcement verified |
| Workflows | 7 seeded defaults + scheduling/tick engine verified |

Build details: 68 API routes, 252 registered tool descriptors (91 core + 161 arsenal), 50 agents in 11 swarm groups, 39 gestures, 14 views, 10 specialist modes.

---

## Honest limitations

- **Single-user, local-first** — legacy multi-user/billing routes remain in the codebase but are not the deployment model; there is no signup, payments, or hosted storage; no paying users or revenue.
- **Agent swarm is deterministic, not LLM-orchestrated** — the 50-agent engine runs real local tool bindings concurrently and reports unmapped/skipped bindings honestly; no cloud planner decides steps. Arsenal tools require Python 3 (stdlib only) and stay read-only/offline; the Docker image installs Python 3.
- **Internet Neural Voices are optional and network-dependent** — 17 curated Edge/ElevenLabs/OpenAI voices require `edge-tts` / API keys; unconfigured providers return an explicit 503 reason and fall back to browser speech. Voice demo cloning (`/api/voice/clone`) maps a demo upload to an F0/pitch-matched curated neural base voice (or an ElevenLabs instant clone when `ELEVENLABS_API_KEY` is set); the local acoustic twin is not a trained voice model. Not ported from Dhiyami: Redis/ETag cache layer, TOTP 2FA, `<think>` stream filter, ADHD concise mode, tesseract OCR, OLED/mobile/PWA/Tauri shells, `/v1/ops/*` routes, Sway cursor, background float popup. The Big Bang 3D universe and interactive 5-layer architecture/flow diagrams are ported and adapted to AURA's real `/api/system/graph` payload.
- **Voiceprint** is a prototype (spectral + envelope) — not forensic-grade; no anti-spoofing model bundled.
- **Streaming ASR WebSocket** endpoint is a 501 placeholder; speech input uses browser Web Speech API / MediaRecorder and server transcription uses Groq Whisper. No offline Whisper/Piper bundled.
- **Electron installers** — standalone build and esbuild bundle are verified; generating installers (`electron-forge make`) requires downloading the Electron binary, not available in my build environment.
- **Camera/MediaPipe liveness** flows need a real browser with camera and microphone; not validated headlessly.
- **OpenUltron Windows-only features** intentionally not ported; Linux-native equivalents with graceful degradation are used instead.

These are documented in `README.md` alongside the feature list — I'd rather show a mature limitations section than pretend everything is finished.

---

## What I'd build next

1. Bundle offline Whisper + Piper so voice works with zero network.
2. Upgrade voiceprint to ECAPA-TDNN + anti-spoofing (AASIST) and add replay-attack tests.
3. Finish Electron installer generation/signing and verify the shell end-to-end on a clean machine.
4. Component-level tests for the gesture runtime; split `tools.ts` and `llm.ts` into smaller modules.
5. Model Lab: versioned prompt snapshots and CI integration so prompt changes can block merges.

---

## Links

- Live portfolio page: [Portfolio URL]
- Demo video: [Demo Video URL]
- Repository: https://github.com/BHARGAV15008/AURA-A-Personal-Assistant
- Architecture diagram: `01_system_architecture.png`
- API reference: `API.md` · Architecture: `ARCHITECTURE.md` · Security: `SECURITY.md`

---

*Placeholders: replace all bracketed fields. See `portfolio/README.md` for the checklist.*
