<div align="center">

<img src="assets/aura-logo.png" alt="AURA logo" width="112" />

# AURA

### Autonomous Universal Reasoning Assistant

**A local-first personal AI assistant that chats, speaks, sees gestures, controls your desktop safely, verifies it's really you before sensitive actions run — with a built-in LLM evaluation lab, a 50-agent Cyber/AI-ML swarm, and a live 3D Big Bang System Universe.**

Built as a single-user workspace for your own machine: conversations, memories, knowledge, biometric profiles, voice clones, and evaluation data live in local SQLite; provider keys stay server-side in `.env.local`. No signup, no hosted storage, and no fabricated AI output.

[![Next.js](https://img.shields.io/badge/Next.js-16.5.3-black)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3.1-149eca)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-strict-3178c6)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.5-339933)](https://nodejs.org/)
[![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003b57)](https://nodejs.org/api/sqlite.html)
[![Tests](https://img.shields.io/badge/tests-140%20passing%20%2F%2028%20files-34d399)](#testing--quality)
[![Benchmark](https://img.shields.io/badge/benchmark-40%2F40%20scenarios-38bdf8)](#testing--quality)
[![Local-first](https://img.shields.io/badge/default%20bind-localhost-34d399)](#security--privacy-model)
[![Personal project](https://img.shields.io/badge/license-personal%20project-64748b)](#license--contact)

<img src="assets/aura-banner.png" alt="AURA — Autonomous Universal Reasoning Assistant" width="100%" />

**[Quick Start](#quick-start)** · **[Features](#features)** · **[Architecture](#architecture)** · **[Tech Stack](TECH_STACK.md)** · **[Screenshots](#see-it-in-action)** · **[Documentation](#documentation)**

</div>

---

## Table of Contents

- [What is AURA?](#what-is-aura)
- [See It in Action](#see-it-in-action)
- [Reference Blueprint Diagrams](#reference-blueprint-diagrams)
- [Core Pillars](#core-pillars)
- [Features](#features)
  - [Chat, Agent Loop & Personas](#chat-agent-loop--personas)
  - [Agent Swarm (50 Agents, 11 Groups)](#agent-swarm-50-agents-11-groups)
  - [Tools & Permission Tiers](#tools--permission-tiers)
  - [Voice Studio, TTS/STT & Voice Demo Cloning](#voice-studio-ttsstt--voice-demo-cloning)
  - [Biometric Authentication (Voice + Face Liveness)](#biometric-authentication-voice--face-liveness)
  - [Gesture & OS Control](#gesture--os-control)
  - [3D Big Bang System Universe](#3d-big-bang-system-universe)
  - [Model Lab](#model-lab)
  - [Memory, RAG & Knowledge](#memory-rag--knowledge)
  - [Security Workbench](#security-workbench)
  - [Health, Telemetry & Caching](#health-telemetry--caching)
- [Architecture](#architecture)
- [Tech Stack at a Glance](#tech-stack-at-a-glance)
- [Requirements](#requirements)
- [Quick Start](#quick-start)
- [Configuration & Local State](#configuration--local-state)
- [Docker](#docker)
- [Desktop App (Electron)](#desktop-app-electron)
- [Security & Privacy Model](#security--privacy-model)
- [Testing & Quality](#testing--quality)
- [Scripts](#scripts)
- [Project Structure](#project-structure)
- [Documentation](#documentation)
- [Known Limitations](#known-limitations)
- [Roadmap](#roadmap)
- [License & Contact](#license--contact)

---

## What is AURA?

Cloud assistants can write text; they can't safely touch your files, move your cursor, or run a workflow on your desktop. Local scripts can touch your machine, but they rarely have permissions, confirmations, identity checks, or evaluation. **AURA brings both sides together** in one Next.js/TypeScript app backed by local SQLite.

It is a **personal, single-user build** — not a multi-tenant SaaS. Legacy auth/billing routes remain in the codebase for compatibility, but the target deployment is one person, one machine, loopback-first.

| Component | What it gives you |
|---|---|
| **Chat & agent runtime** | Streaming SSE chat, multi-iteration tool loop (max 5 rounds), instant-command fast path, 10 specialist modes, EN/HI persona, companion/custom behavior switching, markdown + GFM |
| **Tools & swarm** | **252 built-in tool descriptors** (91 core Tier 0/1/2 + 161 local Cyber/AI-ML arsenal), custom tools, MCP bridge, Tool SDK, and a **50-agent grouped swarm** across 11 domains |
| **Voice Studio** | Real TTS (`espeak-ng`/`espeak`, optional Groq Orpheus, 17 curated Internet Neural Voices), real Groq Whisper STT, and voice demo cloning (acoustic twin or ElevenLabs instant clone) |
| **Biometric gate** | Server-side voiceprint enrollment + spoken challenge, MediaPipe face descriptors + multi-frame liveness, server-issued 15-minute `x-auth-session` sessions |
| **Desktop control** | Gesture Control with 39 MediaPipe gestures, Sway IPC / `swaymsg` / `xdotool` pointer backends, `wtype`, screenshots, clipboard, media/brightness, app launching |
| **3D visualisation** | **3D Big Bang System Universe** around a hollow faceted hex-portal core, with concentric tilted orbit lanes for category markers, software portals, process satellites and activity comets, lane guides, de-overlapped layout, collision-culled labels, curved plasma links, peak-zoom telemetry cards, Simulate Stop cascade, fullscreen, plus an interactive 5-layer architecture diagram and 5 selectable flows |
| **Model Lab** | SQLite eval suites/runs, multi-provider targets, deterministic assertions, latency/token/cost metrics, worst-case USD budget cap, timeouts, regression compare, Markdown/JSON export |
| **Memory & RAG** | Saved memory, global memory, heading-aware knowledge chunks with BM25-lite retrieval and citations, retrieval fencing, optional web enrichment, memory graph |
| **Security workbench** | Rules-of-Engagement scopes, fail-closed `ROE_REFUSAL`, REAL vs SIMULATED connectors, offline crypto lab, hash-chained audit trail, action receipts |
| **Delivery** | Next.js standalone output, multi-stage Docker image, Electron 28 + electron-forge 8 desktop packaging config, GitHub Actions CI |
| **Quality** | **28 Vitest files / 140 passing tests**, **40/40 benchmark scenarios**, TypeScript strict clean, ESLint 0 errors (161 advisory warnings), production build + Electron bundle verified |

---

## See It in Action

> **Honest note on screenshots:** the 9 images under [`portfolio/screenshots/`](portfolio/screenshots/) are **illustrative UI mockups** generated by [`scripts/generate-portfolio-mockups.py`](scripts/generate-portfolio-mockups.py) (hand-built SVG rendered with `rsvg-convert`, each labelled `ILLUSTRATIVE UI MOCKUP`). They are **not real captures** of the running app and some show an earlier 2D-looking graph concept. Replace them with real captures at the same filenames — see [`portfolio/screenshots/README.md`](portfolio/screenshots/README.md) for the capture checklist. No demo video is bundled yet.

<table>
  <tr>
    <td width="33%" align="center">
      <img src="portfolio/screenshots/01-home.png" alt="AURA Home view mockup" width="100%" />
      <br /><b>Home</b> — orb, prompt bar, quick actions, system pulse
    </td>
    <td width="33%" align="center">
      <img src="portfolio/screenshots/02-chat.png" alt="AURA Chat view mockup" width="100%" />
      <br /><b>Chat</b> — streaming agent replies, tools, markdown + GFM
    </td>
    <td width="33%" align="center">
      <img src="portfolio/screenshots/03-visualisation.png" alt="AURA Visualisation view mockup" width="100%" />
      <br /><b>Visualisation (mockup)</b> — the live view now renders the 3D Big Bang universe
    </td>
  </tr>
  <tr>
    <td width="33%" align="center">
      <img src="portfolio/screenshots/04-model-lab.png" alt="AURA Model Lab mockup" width="100%" />
      <br /><b>Model Lab</b> — suites, budgeted runs, metrics and compare
    </td>
    <td width="33%" align="center">
      <img src="portfolio/screenshots/05-gesture.png" alt="AURA Gesture Control mockup" width="100%" />
      <br /><b>Gesture Control</b> — 39 gestures with symbols + System Control
    </td>
    <td width="33%" align="center">
      <img src="portfolio/screenshots/06-voice-vault.png" alt="AURA Voice and Vault mockup" width="100%" />
      <br /><b>Voice &amp; Vault</b> — biometric unlock, Voice Studio, voice clones
    </td>
  </tr>
  <tr>
    <td width="33%" align="center">
      <img src="portfolio/screenshots/07-security.png" alt="AURA Security view mockup" width="100%" />
      <br /><b>Security</b> — ROE scopes, REAL/SIMULATED connectors, offline lab
    </td>
    <td width="33%" align="center">
      <img src="portfolio/screenshots/08-memory.png" alt="AURA Memory view mockup" width="100%" />
      <br /><b>Memory</b> — saved facts, global memory, knowledge base
    </td>
    <td width="33%" align="center">
      <img src="portfolio/screenshots/09-tools.png" alt="AURA Tools view mockup" width="100%" />
      <br /><b>Tools</b> — tiered catalogue with search, filters and pagination
    </td>
  </tr>
</table>

The 3D universe shown live in the app is rendered by [`src/components/SystemGraph3D.tsx`](src/components/SystemGraph3D.tsx) and [`src/components/system-graph/universe3d.ts`](src/components/system-graph/universe3d.ts): a hollow faceted hexagonal stargate host core with counter-rotating gate arcs and a pulsar beam, concentric tilted orbit lanes for category markers, hex-framed software icon portals, process satellites and outer activity comets, orbit-lane guides with travelling sweeps, curved impact-coloured filaments, and collision-culled chamfered labels. It is drawn with a custom 2D-canvas 3D engine (no Three.js).

Open [`portfolio/index.html`](portfolio/index.html) in a browser for the single-file portfolio page.

---

## Reference Blueprint Diagrams

> These 7 PNGs are **reference/blueprint diagrams** prepared for the project proposal and architecture documents. They describe the target production design (for example LangGraph orchestration, PostgreSQL + pgvector, Redis, Qdrant, streaming GLM-ASR, multi-replica Kubernetes). **Not all of it is implemented** in this single-user local build — see [Architecture](#architecture) and [`ARCHITECTURE.md`](ARCHITECTURE.md) for what actually runs. The diagrams are kept for design context and interview discussion.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="01_system_architecture.png" alt="AURA System Architecture blueprint" width="100%" />
      <br /><b>System Architecture blueprint</b> — five layers from clients to external providers
    </td>
    <td width="50%" align="center">
      <img src="03_agent_loop.png" alt="AURA Agent Loop blueprint" width="100%" />
      <br /><b>Agent Loop blueprint</b> — Perceive → Plan → Act → Observe with tiered safety gates
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="02_voice_pipeline.png" alt="Real-Time Voice Pipeline blueprint" width="100%" />
      <br /><b>Real-Time Voice Pipeline blueprint</b> — LISTEN → UNDERSTAND → THINK → SPEAK
    </td>
    <td width="50%" align="center">
      <img src="04_rag_flow.png" alt="Knowledge Base and RAG Flow blueprint" width="100%" />
      <br /><b>Knowledge Base &amp; RAG Flow blueprint</b> — ingest, hybrid retrieve, grounded generate
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="05_deployment_topology.png" alt="Deployment Topology blueprint" width="100%" />
      <br /><b>Deployment Topology blueprint</b> — clients, edge, app replicas, data tier, external APIs
    </td>
    <td width="50%" align="center">
      <img src="06_voice_identity.png" alt="Voice Identity Pipeline blueprint" width="100%" />
      <br /><b>Voice Identity Pipeline blueprint</b> — enroll, challenge-response verify, personalise, speak
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="07_security_copilot.png" alt="Security Copilot Flow blueprint" width="100%" />
      <br /><b>Security Copilot Flow blueprint</b> — hard ROE gate, scope &amp; recon, analyse, report, audit
    </td>
    <td width="50%" align="center">
      <b>Implemented vs. blueprint</b><br />
      <sub>Actual build: Next.js route handlers + TypeScript libraries, SQLite (<code>node:sqlite</code>), local BM25-lite KB retrieval, in-memory prompt cache, Groq Whisper STT, real TTS, server-side voiceprint/face sessions, Docker single container, Electron shell. Blueprint-only: LangGraph/Python services, PostgreSQL + pgvector, Redis, Qdrant, streaming WebSocket ASR, Kubernetes/edge tiers, ECAPA-TDNN/AASIST, XTTS/F5-TTS.</sub>
    </td>
  </tr>
</table>

Companion reference documents sit at the repository root:

| Document | What it is |
|---|---|
| [`01_AURA_Project_Proposal.pdf`](01_AURA_Project_Proposal.pdf) · `.docx` | Project proposal |
| [`02_AURA_Architecture_Blueprint.pdf`](02_AURA_Architecture_Blueprint.pdf) · `.docx` | Architecture blueprint (full tables + JSON examples) |
| [`03_AURA_Tech_Stack_Documentation.pdf`](03_AURA_Tech_Stack_Documentation.pdf) · `.docx` | Original tech-stack documentation |
| [`04_AURA_Developer_Guide.pdf`](04_AURA_Developer_Guide.pdf) · `.docx` | Reference developer guide |

> Duplicate `*-1.pdf` export copies and the raw local `CONVERSATION_HISTORY.md` transcript are gitignored; the primary names above are canonical.

---

## Core Pillars

| Primitive | Responsibility |
|---|---|
| **Conversation** | SSE streaming, markdown + GFM, instant commands, specialist personas, companion/custom behavior switching, citations |
| **Execution** | Tiered tool permissions (T0 read / T1 confirm-once / T2 confirm-every-time), biometric session gate for side effects, workspace-scoped scanners, ROE refusal |
| **Identity** | Server-side voiceprint + face-liveness sessions; client-asserted factor headers and retired unlock endpoints are rejected |
| **Intelligence** | OpenAI-compatible provider failover, deterministic local plans, 50-agent swarm with real local tool bindings, Model Lab with budget caps |
| **Perception & Control** | MediaPipe gestures + face landmarks, clap detection, persistent Sway IPC pointer, OS desktop binaries with capability detection |
| **Observability** | Live/ready probes, P50/P95/P99 latency, tool usage, prompt-cache stats, hash-chained audit + action receipts |

---

## Features

### Chat, Agent Loop & Personas

- Streaming SSE chat (`POST /api/chat`) with typed events: `token`, `tool_call`, `tool_result`, `citation`, `done`.
- **Agent loop** (`src/lib/llm.ts`): up to 5 tool iterations, provider failover across configured endpoints, deterministic plan routing, instant-command fast path for time/math/memory/desktop actions.
- Markdown responses with tables and task lists (`react-markdown` + `remark-gfm`).
- **10 specialist modes:** `general`, `developer`, `researcher`, `aiml`, `projects`, `security`, `pentest`, `monitoring`, `forensics`, `ethicalhacking`, with EN/HI persona support and retrieved-data fencing.
- **Behavior switching:** English/Hinglish requests such as *"behave like a best friend"*, *"girlfriend ki tarah baat karo"*, *"behave like a strict startup investor"* or *"normal assistant ban jao"* persist `companionMode` / `customPersona`; stream tags `[[SET_MODE:…]]` / `[[SET_PERSONA:…]]` are stripped before display.
- Command palette (`Ctrl/⌘+K`), orb/humanoid looks, per-message Speak/Stop with real server TTS.
- Chat itself stays open; **Tier 1+ tools and side-effect instant commands require a verified session**.

### Agent Swarm (50 Agents, 11 Groups)

Powered by [`src/lib/agent-catalog.ts`](src/lib/agent-catalog.ts) and [`src/lib/swarm.ts`](src/lib/swarm.ts), with UI in `SwarmPanel` (Agents & Tasks view):

- **50 specialist agents in 11 domain groups:** 30 cybersecurity/ethical-hacking agents, 17 AI/ML engineering agents, and 3 core agents (coder, AI/ML, vault).
- **Deterministic local execution:** a bounded 5-worker pool runs each selected agent's tool bindings (up to 3 attempts / 2 successful runs per agent) against the 161 arsenal tools, inline helpers (JWT/CVSS/subnet/PII/prompt-injection/password/hash analysis), or aliased AURA core tools. **No cloud LLM planner is called.** Unmapped or failed bindings are reported honestly as skipped/failed.
- **Grouped report:** every mission is stored in SQLite (`swarm_missions`) and rendered as Markdown grouped by domain with `GROUPS / COMPLETED / REAL TOOLS / FINDINGS` totals; export via `/api/agents/swarm/:id?format=md`.
- **API:** `GET /api/agents/catalog` (catalog + counts, system prompts not exposed), `GET/POST /api/agents/swarm`, `GET /api/agents/swarm/:id`. `POST /api/agents/swarm` is gated by `x-auth-session`; `maxDuration = 120`.
- **Controls:** category, group, max agents (1–50, default UI 6), optional target; mission history persisted.

```json
{ "goal": "Estimate KV cache memory and transformer FLOPs for an 8B model", "agentIds": ["llm_architect_agent"], "maxAgents": 6 }
```

### Tools & Permission Tiers

**252 built-in tool descriptors** are exposed in the Tools view, `/api/tools`, MCP catalog, `/api/stats` and `/api/dashboard` (plus enabled custom tools — the 11 seeded custom-tool templates on a fresh profile make `/api/tools` return 263 entries):

| Tier | Count | Behaviour |
|---|---|---|
| **Tier 0** | 213 | Read/info tools — 52 core + 161 arsenal tools, run directly |
| **Tier 1** | 31 | Confirm once; execution surfaces require a verified biometric session |
| **Tier 2** | 8 | Confirm every time — shell, destructive, desktop/OS side effects |

- **91 core chat tools** remain the compact set sent to the LLM (`getToolDescriptors()`) so the tool-calling payload stays small; the **161 arsenal tools** are available to the swarm, the Tools view direct runner, `/api/tools/run`, and MCP.
- **161 local Cyber/AI-ML arsenal tools** live in [`scripts/arsenal/`](scripts/arsenal/) (105 cyber + 56 AI/ML, deterministic, read-only, Python 3 stdlib, `$0`, REAL badge). The JSON bridge is `scripts/arsenal/bridge.py`; file scanners are restricted to `AURA_WORKSPACE_ROOT`. Regenerate descriptors with `node scripts/arsenal/generate-catalog.mjs`. Self-hosted standalone deployments must copy `scripts/arsenal` next to `server.js` or set `AURA_ARSENAL_BRIDGE` (Docker and Electron extraResource already do this).
- **Tools view UX:** 250 ms debounced search, core/cyber/aiml family filters, 24-per-page pagination.
- **Custom tools:** 11 seeded templates evaluated by an allow-listed expression parser (`safe-expr.ts`, no `eval`/`new Function`); shell tools auto-promote to Tier 2; HTTP tools validate schemes.
- **MCP bridge** (`POST /api/mcp`, gated) and **Tool SDK** (`POST /api/tools/sdk`, gated).

### Voice Studio, TTS/STT & Voice Demo Cloning

| Direction | Implementation |
|---|---|
| **Text → Speech** | `POST /api/tts` → local `espeak-ng`/`espeak` WAV (offline, first in `auto` mode) or Groq Orpheus MP3 when `GROQ_TTS_MODEL` is configured and allowed. On 503/unavailable, the client explicitly falls back to browser `speechSynthesis`. |
| **Internet Neural Voices** | Optional 17-voice curated studio (`GET /api/voice/catalog`): 11 Edge Neural voices (`edge-tts`, network, optional Python package), 3 ElevenLabs + 3 OpenAI premade voices (API keys). Selected in **Voice & Vault → Internet Neural Voices**; unconfigured providers return an explicit 503 reason and the client falls back to browser speech. |
| **Voice demo cloning** | **Voice & Vault → Copy / Clone Your Voice Demo** or `POST /api/voice/clone` (multipart `name`, `register: auto\|female\|male`, `language: en\|hi`, `audio` ≤ 15 MB). Server estimates F0 with normalized autocorrelation (WAV parsed directly; other formats via `ffmpeg` with raw 16-bit fallback), stores the demo under `data/voice_clones/` with mode `0600`, and saves a profile in SQLite `voice_clones`. Engine is `acoustic-neural-twin` (pitch-tagged curated Edge base voice) or `elevenlabs-instant` when `ELEVENLABS_API_KEY` is set. Activate with `clone:<id>` (saved as `internetVoiceId`); `/api/tts` resolves it. `GET /api/voice/clone` lists clones, `GET ?demo=<id>` streams the demo, `DELETE ?id=` removes both. |
| **Speech → Text** | Browser MediaRecorder / Web Speech API input; `POST /api/voice/stt` transcribes with Groq Whisper (`whisper-large-v3-turbo`, fallback `whisper-large-v3`) when `GROQ_API_KEY` is set. No fake transcripts. |
| **Streaming ASR** | `/api/voice/asr/ws` is currently a `501` placeholder. No offline Whisper/Piper model is bundled. |

> **Honesty:** the local `acoustic-neural-twin` is a pitch/register-matched curated neural voice, **not** a trained neural voice model. A true instant-clone embedding is only created when `ELEVENLABS_API_KEY` is configured. Demo audio never leaves the machine unless ElevenLabs instant clone is configured.

### Biometric Authentication (Voice + Face Liveness)

Voice and face verification guard side-effecting execution:

1. **Enroll voice** in *Voice & Vault* — real audio sample + mandatory consent. Features are extracted **server-side** (32-D spectral embedding + 64-pt RMS rhythm envelope); raw client feature payloads are rejected.
2. **Enroll face** — MediaPipe 468/478-point landmarks are reduced to a 40-D descriptor stored server-side; a validated reference thumbnail is stored for display only.
3. **Verify to unlock:**
   - **Voice:** single-use 3-word spoken challenge (60 s TTL). Server scores the recording; when `GROQ_API_KEY` is set, the spoken phrase is transcribed and must match the challenge. Bands: **PASS ≥ 0.72**, **REVIEW ≥ 0.60**; flat/synthetic tones are penalized.
   - **Face:** single-use liveness action (blink / smile / open-mouth). Requires **6–60 frames spanning ≥ 400 ms**, geometry consistency, requested action detection, and descriptor cosine similarity **≥ 0.68**. Single-frame submissions are rejected.
4. **Sessions** are issued only by `POST /api/auth-gate` (`verify-face`) or `POST /api/voice-profiles/verify`, stored in SQLite with a **15-minute TTL**, and sent as `x-auth-session`. Client-asserted factor headers (`x-auth-voice`, `x-auth-face`) and retired `create-session`/`unlock` endpoints are ignored/rejected (`403`).

**Protected surfaces** (middleware returns `403` without a valid session): `POST /api/tools/run`, `POST /api/model-lab/runs`, non-GET `/api/gesture`, `POST /api/workflows/run`, `POST /api/agents/swarm`, `POST /api/mcp`, `POST /api/tools/sdk`, and non-GET `/api/security/*`. Chat/instant remain open, but Tier 1+ tools and side-effect instant commands require a verified session.

### Gesture & OS Control

- **Hand tracking:** local MediaPipe hand landmarker (vendored WASM + model in `public/`), no CDN calls.
- **Gesture engine:** 39 configurable gestures (single-hand and two-hand), confidence thresholds, animated symbols, remappable allow-listed commands.
- **Clap detection:** `src/lib/clap-detector.ts` — adaptive noise-floor RMS detector, double-clap window 170–560 ms, single-clap debounce 610 ms; double-clap toggles the process panel / graph process nodes.
- **Pointer control:** capability-probed backends — persistent **Sway IPC** Unix-socket client (framed i3-ipc protocol) → `swaymsg` → `xdotool` — with request timeouts, safe press/release semantics, and cursor smoothing/coalescing.
- **Desktop actions:** `wtype`, `swaymsg`, `xdotool`, `grim`/`import`, `wl-copy`/`wl-paste`, `playerctl`, `wpctl`/`pactl`/`amixer`, `brightnessctl`, `gtk-launch`/`xdg-open`.
- **Runtime:** background `GestureRuntimeProvider` keeps tracking across view switches; browser timer throttling limits tracking when the tab is minimized.

### 3D Big Bang System Universe

- **Engine:** Dhiyami-style `universe3d` math adapted to AURA's real `/api/system/graph` payload (`src/components/system-graph/universe3d.ts`) — custom 2D-canvas perspective projection, no Three.js dependency.
- **Host core:** an angular, **hollow faceted hexagonal stargate** (not a solid sphere) — six translucent crystal facets around a dark inner window, a white-hot spindle nucleus, a pair of counter-rotating segmented gate arcs, an octagonal reticle with vertex jewels, a vertical/horizontal pulsar beam, two tilted accretion ellipses with travelling beads, gravity-wave pulses, and a rotating diamond reticle on hover/select. Its chamfered two-line plate shows the host name over live `apps · running · tasks`. Drawn in the foreground so it stays crisp above links and nodes.
- **Concentric orbit lanes around the core** (nested ellipses at the default camera that read as tilted 3D rings when the camera is orbited; inner → outer):
  - **Layer 4 — category markers** (`group`): dashed octagonal halo + cardinal ticks + faceted glass hexagon + diamond nucleus on the inner lane (radius 138).
  - **Layer 2 — software icon portals** (`software`): real resolved app icons clipped into faceted pointy-top hexagons with accent rims, vertex studs, a diamond impact marker and a chamfered `×N` instance tag, distributed round-robin across four orbit lanes (radii 190 / 216 / 242 / 268).
  - **Layer 1 — process satellites** (`process`, state `R` only): faceted diamond sparks with a 10-segment CPU% turbine meter orbiting their parent app; orphan processes land on a dashed orbit lane (radius 166).
  - **Layer 3 — activity comets** (`activity`): crystal diamonds with a halo diamond, inner glint and double ion tails on the two outer lanes (radii 294 / 310).
- **Readability pass:** 10-iteration screen-space de-overlap relaxes projected nodes apart and keeps a clean breathing halo around the core; labels are chamfered plates drawn after nodes with collision culling (selected / hovered / search matches always win); software labels appear only at meaningful zoom or high CPU/instances; peak-zoom cards are capped at 8. Links are curved, impact-coloured (`critical` / `warn` / `safe`) filaments with travelling plasma packets, softened when not selected.
- **Navigation:** drag for unrestricted 360° rotation; right-drag / Shift-drag, Move tool, or arrow keys to pan; wheel/pinch zoom clamped to 0.35x–4.0x; camera presets Universe / Top / Side / Front / Iso with smooth lerp; drift toggle; fullscreen overlay (`inset-0`, body scroll lock).
- **Deep-space visuals:** 360-star parallax twinkle field, subtle nebula corona, oriented 3D orbit-lane guides with travelling energy sweeps and beads, spawn supernova rings, FX toggle (turning FX off keeps the static hex portal, gate arcs, reticle and orbit lanes).
- **Peak zoom (≥ 1.65x):** inline Needs / Pros / Cons telemetry cards for selected, hovered, search-matched, critical and warning nodes.
- **Simulate Stop cascade:** toggle in the Node Inspector to flash critical/warn links, pulse affected non-safe neighbours, and highlight the blast radius; clears on selection change.
- **Controls:** live scan polling every 6.5 s with pause/resume, manual scan, search (Enter selects first match), labels, FX, layer filter (All / Layers / Apps / Proc / Tasks), layer toggles (Running processes / Activities / Flow links), zoom buttons, reset, fullscreen, blast-radius legend, Node Inspector.
- **Gesture / background bridge:** listens for `aura:zoom` (`{ direction: 'in' | 'out' | 'reset' }`) and `aura:graph:toggle-process-nodes` (`{ enabled? }`, persisted under `localStorage` key `aura.graph.showProcesses`).
- **Honest scope:** only processes in `ps` state `R` become process nodes, so a quiet sample can show 0 running processes while 50+ software aggregates remain.
- **Visualisation view extras:** interactive 5-layer AURA architecture list (L1 Experience & 3D Visualisation → L2 API Gateway & Safety Policy → L3 Intelligence, Speech & Agents → L4 Memory/RAG & Digitalisation → L5 Live Host Telemetry & Audit Chain) and 5 selectable **How It Works** pipelines (Voice/Biometrics, Big Bang 3D Universe, Hybrid Memory + RAG, Digitalisation/Entropy, ROE/Audit Chain) that deep-link into live views. Telemetry gauges, latency histogram, tier breakdown, ROE attack-surface topology, AuraOrb and TaskScanPanel remain.
- **Files:** `src/components/SystemGraph3D.tsx`, `src/components/system-graph/{universe3d.ts,DetailsPanel.tsx,core.ts}`, `src/components/views/VisualisationView.tsx`.

### Model Lab

A local evaluation workspace for comparing prompts/models with measurable results:

- Create named **suites** with a shared system prompt and up to 30 cases with deterministic assertions (`contains`, `exact`, `regex`, `none`) plus `mustNotContain`.
- Run against configured provider/model **targets** (defaults to up to 3 endpoints excluding local ones; targets validated against configured endpoints).
- Calls are plain OpenAI-compatible `/chat/completions` with a **20 s per-call timeout**, overall run timeout (`MODEL_LAB_RUN_TIMEOUT_MS`, default 180 s), and always `max_tokens`-capped.
- **USD budget cap** is checked against a conservative worst-case cost *before* each call; runs stop as `budget_exceeded` with partial results kept.
- Outputs and errors are **redacted before storage**; results include pass rate, latency, token usage, estimated cost, and per-case details.
- **Compare runs:** `improved` / `regressed` / `unchanged` / `added` / `removed` using stable case IDs.
- Download reports as **Markdown** or **JSON**.
- Chat tools: `eval_list_suites` (Tier 0), `eval_run_suite` (Tier 1, requires verified session), `eval_compare_runs` (Tier 0).

### Memory, RAG & Knowledge

- Saved memory, global memory, and knowledge base documents/chunks stored in SQLite.
- **Heading-aware chunking + BM25-lite retrieval** (`src/lib/rag.ts`, tokenized chunks stored in `kb_chunks`) with source filenames, citations, and honest low-confidence fallback; saved/global memories join the retrieval pipeline; optional web search enrichment.
- Retrieved content is fenced as data with provenance before being included in prompts.
- Memory graph UI and **Memory** / **Knowledge** views; "forget" commands remove entries.
- Digitalisation scanner (`POST /api/digitalisation/scan`) ingests local documents into the knowledge flow.

### Security Workbench

- **Rules of Engagement (ROE):** scopes stored in SQLite. Target-touching tools must call `requireScope` first and fail closed with **`ROE_REFUSAL`** when no active scope matches.
- **Connectors:** every security connector is labelled **REAL** or **SIMULATED**; simulations are never presented as live results.
- **Offline crypto lab:** hashing (SHA-256 etc.), JWT inspection, Base64/URL/IP utilities, XOR — all local, no network.
- **Audit chain + action receipts:** security events and side-effecting actions are recorded locally (`audit_chain`, `security_audit_logs`, `action_receipts`, `tool_calls`, `voice_audit_logs`).
- **Security testing tools** cover recon, headers/TLS, DNS/IP intel, logs, threat modelling, pentest planning, secret scanning, file hashes, password strength — for authorized use only. Plus the 161 read-only Cyber/AI-ML arsenal tools.

### Health, Telemetry & Caching

- `GET /api/health/live` — liveness (no DB): service, process uptime, host uptime, timestamp.
- `GET /api/health/ready` — readiness: SQLite probe (`SELECT 1`), WAL journal mode, prompt-cache stats; `503` on DB failure.
- `GET /api/telemetry` — host load/memory/disk, P50/P95/P99 assistant latency from recent messages, tool usage by tool/tier, prompt-cache stats, audit/security snapshots, feedback stats.
- `GET /api/stats/prompt-cache` / `DELETE` — in-memory prompt-prefix cache stats / clear. Cache TTL is 5 minutes, implemented in `src/lib/prompt-cache.ts` (no Redis).
- Optional OpenTelemetry/Sentry packages are present but inert without configuration.

---

## Architecture

```mermaid
flowchart TB
  UI["Browser UI (React 19 / Next.js 16)<br/>14 views · 3D Big Bang universe · interactive architecture flows · gesture runtime"] --> MW["Middleware auth gate<br/>x-auth-session lookup in SQLite"]
  UI --> CHAT["POST /api/chat (SSE)"]
  UI --> ROUTES["68 API route handlers"]

  CHAT --> LOOP["Agent loop (llm.ts)<br/>instant commands · up to 5 tool rounds · provider failover"]
  LOOP --> TOOLS["91 core chat tools · T0/T1/T2 tiers<br/>custom tools · MCP · Tool SDK"]
  LOOP --> RAG["Memory + Knowledge (BM25-lite) RAG"]
  LOOP --> PROVIDERS["OpenAI-compatible providers<br/>GLM · Groq · NVIDIA · Anthropic · Ollama · OpenAI/Gemini/OpenRouter (Model Lab)"]

  ROUTES --> SWARM["Agent Swarm<br/>50 agents · 11 groups · grouped report"]
  ROUTES --> ARSENAL["161 local Cyber/AI-ML tools<br/>Python 3 stdlib bridge"]
  ROUTES --> LAB["Model Lab<br/>suites · runs · budget · compare"]
  ROUTES --> SEC["Security workbench<br/>ROE scopes · connectors · audit"]
  ROUTES --> VOICE["Voice Studio<br/>TTS · STT · voice clones · voiceprint"]
  ROUTES --> PROBES["Health & telemetry<br/>live · ready · P50/P95/P99 · prompt cache"]
  ROUTES --> DESK["OS & gesture control<br/>Sway IPC · swaymsg · xdotool"]
  ROUTES --> MW

  MW --> DB["SQLite (node:sqlite) — 37 tables<br/>local-first data"]
  TOOLS --> DB
  SWARM --> ARSENAL
  SWARM --> DB
  LAB --> DB
  VOICE --> DB
  SEC --> DB
  PROBES --> DB
  LOOP --> DB
```

**Request path:** UI → route handler (SSE for chat) → agent loop resolves provider endpoints → tool calls are validated by tier and server session → results are redacted → streamed back and persisted locally.

**Actual implementation layers:** single Next.js app (App Router + 68 route handlers + TypeScript libraries), SQLite via `node:sqlite`, local files for workspace + voice-clone demos, optional Python 3 stdlib for arsenal tools, optional Electron wrapper and Docker image. The production blueprint's Python/LangGraph services, PostgreSQL + pgvector, Redis, Qdrant and Kubernetes topology are **not** implemented.

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for the full runtime layers and flow, and [`API.md`](API.md) for the endpoint reference.

---

## Tech Stack at a Glance

| Layer | Technology |
|---|---|
| **Web app** | Next.js 16.5.3 (App Router), React 19.3.1, TypeScript 5.9.3 (strict), Tailwind CSS 4.3.5, lucide-react |
| **Backend** | Next.js Route Handlers (68 routes), Node.js `>=22.5` (verified 26.15.1; CI Node 22), SSE streaming |
| **Storage** | SQLite via Node's built-in `node:sqlite` (`DatabaseSync`), 37 tables when voice clones are present, no ORM or native addon; JSON workspace under `data/`; in-memory prompt cache (5-min TTL) |
| **AI / LLM** | OpenAI-compatible HTTP providers: GLM/Z.ai gateway, Groq, NVIDIA NIM, Anthropic-compatible gateway, Ollama; Model Lab also targets OpenAI, Gemini, OpenRouter |
| **Voice** | Local `espeak-ng`/`espeak` TTS, optional Groq Orpheus TTS, optional Edge/ElevenLabs/OpenAI neural voices (17 curated), voice demo cloning (acoustic twin / ElevenLabs instant clone), Groq Whisper STT, browser Web Speech fallbacks |
| **Vision / gestures** | `@mediapipe/tasks-vision` 1.5.0 with locally vendored WASM + hand/face models |
| **3D visualisation** | Custom 2D-canvas 3D engine (`SystemGraph3D.tsx`, `system-graph/universe3d.ts`) — no Three.js |
| **Markdown** | `react-markdown` 10.1.0 + `remark-gfm` 4.0.1 |
| **Desktop** | Electron 28.3.3, electron-forge 8.1.2, esbuild bundling, Next.js standalone server spawned on loopback; `scripts/arsenal` shipped as an extra resource |
| **Docker** | Multi-stage build on `node:22-alpine`, unprivileged user, `/app/data` volume, Python 3 installed for arsenal |
| **Observability** | `/api/health/live`, `/api/health/ready`, `/api/telemetry` (P50/P95/P99), prompt-cache stats; optional OpenTelemetry/Sentry packages |
| **Quality** | Vitest 2.1.9 (28 files / 140 tests), ESLint 10 flat config (0 errors / 161 warnings), `next typegen` + `tsc --noEmit`, 40-scenario benchmark, GitHub Actions CI |

Full layer-by-layer details, versions and trade-offs: **[`TECH_STACK.md`](TECH_STACK.md)**.

---

## Requirements

- **Node.js >= 22.5.0** — required for built-in `node:sqlite` (verified on Node 26.15.1; CI uses Node 22)
- **npm** — install with `--legacy-peer-deps` (peer dependency resolution requirement)
- **Python 3** — stdlib only, for the 161 local Cyber/AI-ML arsenal tools (`scripts/arsenal/bridge.py`). Installed in the Docker image; Electron needs host Python 3. Core chat tools still work without it, and arsenal tool calls return an explicit error if Python is missing.
- A **Chromium-based browser** for camera, microphone, MediaPipe, and Web Speech features

Optional Linux binaries — features degrade gracefully and report available capabilities when missing:

| Feature | Binaries |
|---|---|
| Local TTS | `espeak-ng` or `espeak` |
| Internet neural voices | optional `edge-tts` Python package or CLI (`pip install edge-tts`; network needed), or `ELEVENLABS_API_KEY` / `OPENAI_API_KEY` for cloud voices |
| Voice demo decoding | `ffmpeg` (WAV PCM uploads are parsed directly without it) |
| Audio recording | `arecord`, `aplay` |
| Wayland desktop control (Sway/i3) | `wtype`, `swaymsg` |
| X11 pointer fallback | `xdotool` |
| Screenshot / clipboard | `grim` (or ImageMagick `import`), `wl-copy` / `wl-paste` |
| Media / volume / brightness | `playerctl`, `wpctl` or `pactl` or `amixer`, `brightnessctl` |
| App launching | `gtk-launch`, `xdg-open` |

---

## Quick Start

```bash
# 0. Clone
git clone https://github.com/BHARGAV15008/AURA-A-Personal-Assistant.git
cd AURA-A-Personal-Assistant

# 1. Install dependencies (required flag for peer resolution)
npm install --legacy-peer-deps

# 2. Create local env and add at least one provider key
cp .env.example .env.local
#   Examples:
#   GLM_API_KEY=...                      (GLM / Z.ai gateway)
#   GROQ_API_KEY=...                     (Groq LLM, Whisper STT, optional Orpheus TTS)
#   NVIDIA_API_KEY=...                   (NVIDIA NIM)
#   ANTHROPIC_API_KEY=...                (Anthropic-compatible gateway)

# 3. Start the dev server
npm run dev
```

Open **http://localhost:3000**.

- The SQLite database is created automatically at `AURA_DB_PATH` (default `./data/aura.db`).
- Without AI provider keys the UI and local features still load, but chat/agent responses need a configured provider or a local Ollama endpoint.
- Voice output falls back to local `espeak-ng` or browser speech; voice input can use browser Web Speech API or server Whisper when `GROQ_API_KEY` is set.

### Production build

```bash
npm run build
npm start
```

`next build` emits `.next/standalone/server.js` (used by Electron packaging). To run the standalone server directly:

```bash
PORT=3000 HOSTNAME=127.0.0.1 AURA_DB_PATH=/path/to/aura.db NODE_ENV=production \
  node .next/standalone/server.js
```

### First-run tour

| Step | Where | What to try |
|---|---|---|
| 1 | **Home / Chat** | Ask *"Calculate 15*4+2"* for the instant path, then a normal question for streaming + tools |
| 2 | **Voice & Vault** | Enroll a voice profile with consent, upload a demo in *Copy / Clone Your Voice Demo*, select an Internet Neural Voice |
| 3 | **Gesture Control** | Grant camera, enable tracking, try a gesture; double-clap toggles graph process nodes |
| 4 | **Visualisation** | Explore the Big Bang universe, switch camera presets, select nodes, try Simulate Stop, open fullscreen |
| 5 | **Model Lab** | Create a suite with 2–3 assertions, run it within a budget cap, compare runs |
| 6 | **Agents & Tasks** | Run a small 6-agent swarm mission and download the grouped Markdown report |
| 7 | **Security** | Add an ROE scope, check REAL/SIMULATED connectors, run the offline crypto lab |

---

## Configuration & Local State

All knobs live in [`.env.example`](.env.example). Key variables:

| Variable | Purpose |
|---|---|
| `AURA_DB_PATH` | SQLite database file path (default `./data/aura.db`); voice-clone demos are stored in `voice_clones/` beside it |
| `LLM_PROVIDER`, `OPENAI_BASE_URL`, `GLM_API_KEY`, `GLM_MODEL`, `GLM_FAST_MODEL`, `GLM_VISION_MODEL` | Primary GLM / OpenAI-compatible gateway |
| `GROQ_API_KEY`, `GROQ_MODEL` | Groq LLM, Whisper STT, optional Orpheus TTS |
| `NVIDIA_API_KEY`, `NVIDIA_BASE_URL`, `NVIDIA_MODEL` | NVIDIA NIM provider |
| `ANTHROPIC_BASE_URL`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Anthropic-compatible gateway |
| `OLLAMA_BASE_URL`, `OLLAMA_SECURITY_MODEL` | Local Ollama endpoint (offline / security brain) |
| `AURA_TTS_PROVIDER` | `auto` (local espeak first; Orpheus only if configured), `local`, `groq`, or `browser` |
| `GROQ_TTS_MODEL`, `GROQ_TTS_VOICE`, `GROQ_STT_MODEL` | Groq Orpheus TTS + Whisper STT settings |
| `AURA_EDGE_TTS_BIN`, `ELEVENLABS_API_KEY`, `ELEVENLABS_TTS_MODEL` | Optional Internet Neural Voices (Edge TTS runner; ElevenLabs premade + instant-clone voices) |
| `OPENAI_API_KEY` / `OPENAI_TTS_API_KEY`, `OPENAI_TTS_MODEL`, `OPENAI_TTS_BASE_URL` | Optional OpenAI TTS HD voices, kept separate from the LLM gateway base URL |
| `MODEL_LAB_DEFAULT_BUDGET_USD` | Default USD budget cap per Model Lab run (`0.5`) |
| `MODEL_LAB_RUN_TIMEOUT_MS` | Overall run timeout in ms (default `180000`, range 5000–900000) |
| `MODEL_LAB_ASSUMED_MAX_TOKENS` | Worst-case completion tokens assumed for pre-call budget check (`512`) |
| `MODEL_LAB_FALLBACK_PRICE_IN_PER_M` / `MODEL_LAB_FALLBACK_PRICE_OUT_PER_M` | Fallback USD per 1M tokens for unpriced models |
| `AURA_NODE_BIN`, `AURA_URL` | Electron shell: host Node binary override and existing server URL |
| `AURA_PYTHON_BIN`, `AURA_ARSENAL_BRIDGE`, `AURA_WORKSPACE_ROOT` | Python 3 binary for arsenal packs, optional absolute bridge path, and workspace root that arsenal file scanners may read |
| `JWT_SECRET` | Optional stable HMAC secret for legacy account tokens (32+ chars); if unset, an ephemeral random secret is generated per process |
| `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_KEY_ID` | Razorpay billing webhook signing secret (signed webhooks fail closed with 503 when unset) and optional live-gateway key id |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_WEBHOOK_SECRET` | Telegram channel bridge (optional; webhook secret verification when set) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Optional Google OAuth compatibility routes |
| `AURA_HOME_CITY`, `AURA_TIMEZONE`, `AURA_LOCALE`, `AURA_REGION` | Personal defaults for weather/morning brief/time display (no home city or timezone hardcoded; timezone falls back to the host's) and data-residency label |

**Local state layout:**

| Path | Purpose |
|---|---|
| `data/aura.db` (or `AURA_DB_PATH`) | SQLite database (37 tables: conversations, memories, KB, tools, audit, biometrics, eval, swarm, voice clones, …) |
| `data/voice_clones/` | Uploaded voice-clone demo files (mode `0600`) |
| `data/workspace/` | Local workspace files for document flows |
| `.env.local` | Provider keys and optional secrets (gitignored, owner-only `0600` on local setups, never sent to the client or packaged into Electron) |
| `data/aura.db` | SQLite database created with owner-only `0600` permissions; stores provider keys in the local settings row, never returned by APIs or exports |
| `public/mediapipe/`, `public/models/` | Vendored MediaPipe WASM + hand/face landmark models (offline, no CDN) |

---

## Docker

A multi-stage [`Dockerfile`](Dockerfile) builds the Next.js standalone output and runs it as an unprivileged user with a persistent `/app/data` volume.

```bash
docker compose up --build
```

The compose file mounts a named volume for `/app/data` (SQLite). Provide API keys through your shell environment or an `env_file`. The image listens on port 3000. The runner image installs `python3` (Alpine package) and copies `scripts/arsenal/` so all 161 local arsenal tools work inside the container.

---

## Desktop App (Electron)

The desktop shell lives in [`electron/`](electron/) and uses:

- Next.js `standalone` output bundled with the app
- esbuild-bundled Electron `main` / `preload` (`npm run electron:build-main`) into `dist-electron/`
- Forge config ([`forge.config.ts`](forge.config.ts)) targeting Linux (`deb`), macOS (`dmg`), and Windows (`squirrel`)
- Server spawn on a free loopback port using host Node (`AURA_NODE_BIN` override); database and workspace stored under Electron `userData`
- `scripts/arsenal` copied as a Forge extra resource (`AURA_ARSENAL_BRIDGE`) so swarm/arsenal tools work in packaged builds when host Python 3 is available

```bash
npm run electron:build-main   # bundle main/preload with esbuild
npm run electron:dev          # build bundle + dev server + Electron window
npm run electron:build        # production build + Forge package
npm run electron:make         # build + Forge installers
```

> Installer generation (`electron-forge make`) and launching the Electron shell require downloading the Electron binary, which was not available in the build environment. The standalone server bundle and esbuild bundle are verified; see [Known limitations](#known-limitations).

---

## Security & Privacy Model

- **Server-side trust boundary:** sessions are issued by verified biometric challenges, stored in SQLite, and validated by middleware. The browser cannot assert its own unlock state.
- **Least privilege by default:** three tool tiers; Tier 2 actions confirm every time; shell tools in custom tools auto-promote to Tier 2. Swarm missions require a verified biometric session and run only read-only local tools.
- **Workspace-scoped arsenal scanners:** Python file/secret/config audits resolve paths only within `AURA_WORKSPACE_ROOT` and fail closed outside it; nothing in the arsenal pack performs network requests or mutates the filesystem.
- **Secret redaction (`policy.ts`):** private keys, API tokens, cloud keys, JWTs, bearer tokens, Telegram tokens, labelled secrets/passwords, OTPs, Luhn-valid card numbers, and configured env secrets are redacted from assistant output, tool results sent to the model, clipboard reads, instant replies, TTS text, stored Model Lab outputs, action receipts, and error messages.
- **No hardcoded secrets or credentials:** `.env.example` ships only blank placeholders; signed Razorpay webhooks fail closed if `RAZORPAY_WEBHOOK_SECRET` is unset; legacy JWTs use `JWT_SECRET` or a per-process random secret; settings/DPDP exports mask stored provider keys; SQLite/voice-clone files are created `0600`; local defaults (home city/timezone) come from env or the host instead of baked-in values.
- **Prompt-injection defence:** retrieved documents and web results are fenced as data; tool plans are restricted to registered tools; output scanning redacts credential-shaped strings.
- **Safe custom tools:** allow-listed expression parser, no `eval`/`new Function`; HTTP tools validate schemes.
- **Local voice clones:** demo audio is stored on disk with mode `0600` under `data/voice_clones/`, and clone route access is scoped by the resolved local user. Sending a demo to ElevenLabs is opt-in through `ELEVENLABS_API_KEY`.
- **Security headers** in `next.config.ts`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and a restrictive `Permissions-Policy` (camera/microphone self only).
- **Secrets stay out of the client:** provider keys live in `.env.local` (gitignored, kept owner-only `0600` on local setups; sample template ships blank placeholders), are never committed, and are stripped from Electron packaging. The settings API and DPDP/privacy export mask them, and action receipts are redacted on write and read. Local `.claude/` and `.opencode/` settings, databases, voice demos and build output are gitignored.
- **No telemetry required:** optional OpenTelemetry/Sentry packages are inert without configuration.

Read [`SECURITY.md`](SECURITY.md) for the full policy.

---

## Testing & Quality

Verified on the current tree:

| Check | Result |
|---|---|
| `npm run test` | **28 files / 140 tests passing** |
| `npm run typecheck` | Clean (TypeScript strict) |
| `npm run lint` | **0 errors** (161 advisory warnings — mostly hook dependency/effect advisories and `<img>` usage) |
| `npm run build` | Clean Next.js production build + standalone output |
| `npm run electron:build-main` | Clean esbuild bundle to `dist-electron/` |
| Benchmark | **40 / 40 scenarios** (smoke 13 + full 27), proof in `benchmark-results/` |

The test suite covers IPC framing against a real Unix socket server, pointer backends, auth bypass attempts, ROE refusals, filesystem path safety, custom tool validation, workflow templating, LLM failover, Model Lab, voiceprint/face liveness, gesture config/engine/visuals, clap detection, the agent loop, the 50-agent swarm catalog/engine/routes, the 161-tool arsenal pack, the Internet Neural Voice catalog, voice demo cloning, companion/persona behavior switching, and health/telemetry probes.

```bash
npm run test          # Vitest suite
npm run typecheck     # next typegen && tsc --noEmit
npm run lint          # ESLint flat config
npm run bench:smoke   # fast benchmark gate
npm run bench:full    # full 40-scenario benchmark (13 smoke + 27 full)
```

CI (`.github/workflows/benchmark.yml`) runs lint/typecheck, unit tests, benchmark smoke, production build, nightly/main full benchmark, and Docker image build on pushes to `main`.

---

## Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start Next.js dev server on port 3000 |
| `npm run build` | Production build (`.next/standalone`) |
| `npm start` | Start production server |
| `npm run lint` | ESLint flat config (`eslint .`) |
| `npm run typecheck` | `next typegen && tsc --noEmit` (generates `next-env.d.ts` + route types, then typechecks) |
| `npm run test` / `test:watch` | Vitest run / watch |
| `npm run bench:smoke` / `bench:full` / `bench:ci` | Benchmark suites |
| `npm run electron:build-main` | Bundle Electron main/preload with esbuild |
| `npm run electron:prepare` | Stage static/public assets, strip env/data for packaging |
| `npm run electron:dev` | Bundle + dev server + Electron window |
| `npm run electron:build` / `electron:make` / `electron:publish` | Forge package / make installers / publish |

Helper scripts in `scripts/`:

- `arsenal/bridge.py` — Python 3 stdlib JSON bridge for the 161 Cyber/AI-ML arsenal tools
- `arsenal/cyber_arsenal_pack.py`, `arsenal/aiml_arsenal_pack.py` — deterministic tool packs ported from Dhiyami
- `arsenal/generate-catalog.mjs` — regenerate `src/lib/arsenal-data.ts` from the Python packs
- `fill-portfolio.mjs` — fill identity/link placeholders across the career kit
- `generate-portfolio-mockups.py` — regenerate the 9 illustrative UI mockups
- `build-electron.mjs`, `prepare-desktop.mjs` — Electron bundle and packaging prep
- `benchmark.ts`, `cost_model.py`, `eval_harness.py`, `load-test.js`, `migrate-add-user-id.ts`

---

## Project Structure

```
.
├── assets/                      # README logo + banner (SVG source + PNG)
├── src/
│   ├── app/
│   │   ├── api/                 # 68 route handlers (chat, tools, model-lab, voice, agents/swarm, security, health, …)
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx             # single-page shell; views switch internally
│   ├── components/
│   │   ├── views/               # 14 sidebar views + SwarmPanel + VisualisationView + System Control panel
│   │   ├── system-graph/        # universe3d.ts, DetailsPanel.tsx, core.ts, canvas-nodes.ts
│   │   ├── AuraShell.tsx, AuraBrandLogo.tsx, AuraOrb.tsx, AuraHumanoid.tsx, AuraCore.tsx
│   │   ├── GestureRuntimeProvider.tsx, GestureVisuals.tsx
│   │   ├── SystemGraph3D.tsx, CommandPalette.tsx, MarkdownMessage.tsx
│   │   └── VisionModePanel.tsx, Waveform.tsx, FileSystem3D.tsx
│   ├── hooks/                   # useGlmAsr
│   ├── lib/
│   │   ├── llm.ts, tools.ts, pro-tools.ts, agents.ts, persona.ts, prompt-cache.ts
│   │   ├── agent-catalog.ts, swarm.ts, arsenal.ts, arsenal-data.ts (generated)
│   │   ├── auth-gate.ts, voiceprint.ts, face-descriptor.ts, voice-clone.ts, policy.ts
│   │   ├── db.ts, memory-extract.ts, rag.ts, workflows.ts, scheduler.ts
│   │   ├── model-lab.ts, server-tts.ts, server-stt.ts, client-tts.ts, voice-catalog.ts
│   │   ├── desktop.ts, pointer.ts, sway-ipc.ts, gesture-*.ts, clap-detector.ts
│   │   ├── security/            # ROE gate, connectors, offline tools
│   │   └── custom-tools.ts, tool-sdk.ts, mcp.ts, safe-expr.ts, audit-chain.ts
│   └── middleware.ts            # biometric session gate for execution endpoints
├── electron/                    # main, preload, server spawn, tray, wake word, capture (models/)
├── public/
│   ├── mediapipe/wasm/          # vendored MediaPipe WASM
│   ├── models/                  # hand + face landmarker models
│   └── icon.*, installer.gif, dmg-background.png
├── scripts/                     # benchmarks, Electron build/prepare, helpers
│   └── arsenal/                 # 161-tool Python 3 stdlib packs + JSON bridge + generator
├── tests/                       # 28 Vitest files (+ setup.ts) / 140 tests
├── portfolio/                   # career kit: case study, resume, startup/freelance kits, index.html, 9 mockups
├── benchmark-results/           # benchmark run outputs
├── apps/, services/             # Ultron-derived helper scaffolds (HomeBox bridge, mobile UI, Python service stubs — not required for the main app)
├── deploy/                      # production deployment reference configs (not the local-first runtime)
├── data/                        # local SQLite database + voice-clone demos + workspace (gitignored)
├── reference diagrams & docs    # API.md, ARCHITECTURE.md, SECURITY.md, 01–07_*.png, proposal/blueprint PDFs + DOCX
├── Dockerfile, docker-compose.yml, .dockerignore
├── forge.config.ts, next.config.ts, vitest.config.ts, vite.config.ts, eslint.config.mjs
└── package.json
```

---

## Documentation

| Document | What it covers |
|---|---|
| [`TECH_STACK.md`](TECH_STACK.md) | Full technology breakdown: frameworks, versions, libraries, data, AI/voice/vision stack, tooling, decisions |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Implemented runtime layers, request flow, auth gate flow, voice pipeline, Model Lab, deployment |
| [`API.md`](API.md) | Endpoint reference, auth gate rules, Model Lab API, security, voice, clone and health contracts |
| [`SECURITY.md`](SECURITY.md) | Identity, sessions, redaction, tiers, ROE, privacy model |
| [`OPENULTRON_FEATURE_MAP.md`](OPENULTRON_FEATURE_MAP.md) | Feature parity map and verification snapshot |
| [`ROADMAP.md`](ROADMAP.md) | Delivered milestones and optional remaining work |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Conventions, testing pyramid, where things live |
| [`COST_MODEL.md`](COST_MODEL.md) | Cost model notes and scripts |
| [`portfolio/README.md`](portfolio/README.md) | Career kit: resume, case study, security track, startup kit, freelance kit, demo scripts, `index.html` |
| [`portfolio/screenshots/README.md`](portfolio/screenshots/README.md) | Screenshot capture checklist and mockup regeneration |
| Diagrams | `01_system_architecture.png`, `02_voice_pipeline.png`, `03_agent_loop.png`, `04_rag_flow.png`, `05_deployment_topology.png`, `06_voice_identity.png`, `07_security_copilot.png` (reference blueprints) |
| Reference PDFs | `01_AURA_Project_Proposal.pdf`, `02_AURA_Architecture_Blueprint.pdf`, `03_AURA_Tech_Stack_Documentation.pdf`, `04_AURA_Developer_Guide.pdf` (+ `.docx`) |

---

## Known Limitations

- **Voiceprint scoring** is a prototype signal-processing model (32-D spectral embedding + 64-pt RMS envelope). It is tuned for single-user convenience — not forensic identity. Production would use ECAPA-TDNN + anti-spoofing embeddings (e.g. AASIST).
- **Voice demo cloning:** the default `acoustic-neural-twin` engine estimates F0, picks a curated Edge neural base voice and applies a pitch tag — a pitch/register approximation, not a trained neural voice clone. A true instant clone is only created when `ELEVENLABS_API_KEY` is configured. Cloned demo files are stored unencrypted locally under `data/voice_clones/` (mode `0600`). There is no demo-based cloning UI for arbitrary local models (XTTS/F5-TTS not bundled).
- **Groq Orpheus TTS** is English-only and requires accepting model terms in the Groq console; when blocked or unset, local `espeak-ng` or the browser Web Speech fallback is used. Internet Neural Voices are optional network TTS (Edge `edge-tts` package, ElevenLabs/OpenAI keys).
- **Arsenal tool packs require Python 3** (stdlib only) and are deterministic/read-only. When Python 3 is missing, arsenal tools remain listed but return an explicit `ok: false` error; the Docker image installs Python 3. The swarm engine executes real local tools but is not an LLM-orchestrated planner, and some agent bindings without a local executor are reported as skipped.
- **Streaming ASR** (`/api/voice/asr/ws`) is a `501` placeholder. Live mic input uses the browser Web Speech API; server transcription uses Groq Whisper. No offline Whisper/Piper model is bundled.
- **Electron packaging:** the Next.js standalone build and esbuild bundle are verified; full `electron-forge make` installer generation and launching the Electron shell require downloading the Electron binary, which was unavailable in the build environment.
- **Camera / MediaPipe / liveness flows** require a real browser with camera and microphone and cannot be validated headlessly.
- **Background gesture/clap tracking** is limited when the browser tab is minimized (browser timer throttling).
- **OpenUltron Windows-only features** (startup registry, Windows UI Automation, phone webhooks, etc.) are intentionally not ported; Linux-native equivalents or capability reporting are used instead. Ultron-derived scaffolds under `apps/` and `services/` are not part of the main local-first runtime.
- **Single-user / personal build** — legacy multi-user/auth/billing routes remain in the codebase for compatibility but are not the target deployment model. No multi-tenant isolation or hosted billing is provided.
- **The reference production blueprint** (PostgreSQL + pgvector, Redis, FastAPI/LangGraph orchestrator, Kubernetes, hosted models, streaming GLM-ASR, ECAPA-TDNN/AASIST, XTTS) is aspirational and not implemented in this local-first build. Prompt caching is in-memory (5-min TTL), not Redis.
- **Dhiyami features intentionally not ported:** Redis/ETag response cache, TOTP 2FA, `<think>` stream filter, ADHD concise mode, Tesseract OCR, OLED/mobile/PWA/Tauri shells, live window voice trigger, `/v1/ops/*` routes, Sway IPC cursor (AURA uses its own Sway IPC pointer), background float popup. The Big Bang 3D universe, interactive architecture/flows, 50-agent swarm, 161-tool arsenal, Internet Neural Voices and voice demo cloning were ported/adapted.
- **Portfolio screenshots in `portfolio/screenshots/`** are illustrative UI mockups, not real captures. Portfolio links `[Portfolio URL]`, `[Demo Video URL]`, `[LinkedIn URL]`, `[City, Country]` remain placeholders until provided.
- **No browser-engine visual regression test** is bundled; the 3D canvas is verified by typecheck, lint, unit tests and production build, with visual inspection done manually in the user's browser.

---

## Roadmap

Delivered milestones and optional next steps are tracked in [`ROADMAP.md`](ROADMAP.md). Highlights of optional future work:

- Bundle an offline ASR/TTS model or implement the streaming ASR WebSocket
- Upgrade the local acoustic-twin voice clone to a true self-hosted zero-shot model; add stronger voiceprint anti-spoofing
- Optional Redis-backed prompt cache and ETag middleware
- Complete Electron installer generation and signing once the Electron binary is available
- Add component-level tests for `GestureRuntimeProvider` and browser visual regression for the 3D canvas
- Possible features: AI Red-Team Lab, Startup Security Baseline, Repo Copilot PR preflight, Ops digest
- Clean up legacy multi-user/billing surfaces not used by the personal build
- Replace illustrative portfolio mockups with real app captures and record the 2-minute demo video

---

## License & Contact

No license file is currently included in this repository. This is a personal project — contact the author before reusing or redistributing the code.

**Bhargav Jani**
- Email: cyberspaceguardians@gmail.com
- Phone: +91 94297 64046
- GitHub: [github.com/BHARGAV15008](https://github.com/BHARGAV15008)
- Repository: [github.com/BHARGAV15008/AURA-A-Personal-Assistant](https://github.com/BHARGAV15008/AURA-A-Personal-Assistant)

<div align="center">

**Built for local-first personal AI.**

[Tech Stack](TECH_STACK.md) · [Architecture](ARCHITECTURE.md) · [API](API.md) · [Security](SECURITY.md) · [Case Study](portfolio/case-study.md)

</div>
