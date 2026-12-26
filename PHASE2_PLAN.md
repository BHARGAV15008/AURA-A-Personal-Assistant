# AURA Phase 2 — v1.0 Cloud (Personal Edition)

**Duration**: 6 weeks (Weeks 7-12)  
**Scope**: Personal use only — **no payments, unlimited voice/text**  
**Goal**: Electron desktop app with on-device wake word, production telemetry, eval harness

---

## Modified Scope (Personal Edition)

| Original Phase 2 | Personal Edition |
|------------------|------------------|
| Payments (Razorpay INR) | ❌ Removed |
| Tier limits (Free/Plus/Pro) | ❌ All unlimited |
| 100 paying users | ✅ Single user (you) |
| Churn <8%/mo | N/A |
| NPS ≥40 | ✅ Self-evaluation |

---

## Sprint 4 — Electron Desktop Alpha (Weeks 7-8)

### Goal
Native desktop app with on-device wake word ("Aura"), OS app control, screen capture for vision.

### Tasks

| ID | Task | Est. | Acceptance Criteria |
|----|------|------|---------------------|
| 4.1 | **Electron Scaffold** | 2d | |
| | 4.1.1 Add Electron + Electron Forge to project | 0.5d | `npm run electron:dev` launches Next.js in Electron |
| | 4.1.2 Configure main process (window, menu, IPC) | 1d | Frameless window, dark glassmorphism, global shortcuts |
| | 4.1.3 Preload script for secure IPC (contextBridge) | 0.5d | `window.electronAPI` exposed, no Node in renderer |
| 4.2 | **On-Device Wake Word (openWakeWord)** | 3d | |
| | 4.2.1 Install openWakeWord + TensorFlow.js node | 0.5d | Model loads in main process |
| | 4.2.2 Audio capture (node-record-lpcm16 / microphone-stream) | 1d | 16kHz mono stream from default mic |
| | 4.2.3 KWS inference loop (50ms frames, 0.5 threshold) | 1d | "Aura" detected → IPC to renderer → voice session starts |
| | 4.2.4 Barge-in integration (VAD + stop TTS) | 0.5d | Speaking while TTS plays interrupts within 150ms |
| 4.3 | **OS App Control (open_app tool → real)** | 2d | |
| | 4.3.1 macOS: `open -a` / Windows: `start` / Linux: `xdg-open` | 1d | `open_app` tool executes real OS command |
| | 4.3.2 App whitelist (configurable, default: VS Code, Chrome, Terminal, Finder/Explorer) | 0.5d | Only whitelisted apps launchable |
| | 4.3.3 Confirmation toast (Tier 1) before launch | 0.5d | "Shall I open VS Code?" with Yes/No |
| 4.4 | **Screen Capture for Vision** | 2d | |
| | 4.4.1 `desktopCapturer` for screen/window sources | 1d | "What am I looking at?" → captures active window |
| | 4.4.2 GLM-4.5V integration (send frame + context) | 0.5d | Vision queries work via existing `/api/chat` |
| | 4.4.3 Privacy shutter (system tray toggle) | 0.5d | Mic/camera indicator, one-click disable |
| 4.5 | **System Tray & Global Shortcuts** | 1d | |
| | 4.5.1 Tray icon with status (idle/listening/thinking/speaking) | 0.5d | Visual state matches voice pipeline |
| | 4.5.2 Global shortcut: `Ctrl+Shift+A` → toggle listening | 0.5d | Works from any app |
| | 4.5.3 Auto-start on login (configurable) | | |

---

## Sprint 5 — Production Telemetry & Hardening (Weeks 9-10)

### Goal
Observability stack, crash reporting, performance budgets, security audit.

### Tasks

| ID | Task | Est. | Acceptance Criteria |
|----|------|------|---------------------|
| 5.1 | **OpenTelemetry + Jaeger** | 1d | Traces from renderer → main → API → tools |
| 5.2 | **Sentry (Electron + Next.js)** | 1d | Source maps uploaded, PII scrubbed |
| 5.3 | **Prometheus + Grafana** | 1d | Dashboards: voice latency, tool success, memory, CPU |
| 5.4 | **Crash Recovery** | 1d | App restarts to last session, voice session recovers |
| 5.5 | **Security Audit** | 2d | CSP headers, IPC validation, no Node in renderer, permissions audit |
| 5.6 | **Performance Budgets** | 1d | p50 voice ≤1.2s, cold start <3s, memory <300MB |

---

## Sprint 6 — Eval Harness & Release (Weeks 11-12)

### Goal
Automated evaluation, release packaging, documentation.

### Tasks

| ID | Task | Est. | Acceptance Criteria |
|----|------|------|---------------------|
| 6.1 | **Eval Harness (40 scenarios + 10 vision)** | 2d | `npm run eval` runs headless, outputs JUnit |
| 6.2 | **Golden Set Expansion** | 1d | 100 annotated turns (EN/HI, tools, vision, security) |
| 6.3 | **Electron Forge Packaging** | 2d | `.dmg` (macOS), `.exe` (Windows), `.AppImage` (Linux) |
| 6.4 | **Auto-updater** | 1d | Checks GitHub Releases, silent background download |
| 6.5 | **Documentation** | 1d | `DESKTOP_GUIDE.md`, `TROUBLESHOOTING.md`, keyboard shortcuts |
| 6.6 | **Release v1.0** | | Tag `v1.0.0`, publish artifacts, announce |

---

## Technical Architecture (Phase 2 Additions)

```
┌─────────────────────────────────────────────────────────────┐
│                    Electron Main Process                     │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────┐ │
│  │ openWakeWord │  │ Audio Capture│  │ desktopCapturer    │ │
│  │ (KWS Model)  │◄─│ (16kHz mono) │  │ (screen/window)    │ │
│  └──────┬───────┘  └──────────────┘  └────────┬───────────┘ │
│         │ IPC: wake-word-detected             │ IPC: frame  │
│         ▼                                     ▼             │
│  ┌────────────────────────────────────────────────────────┐ │
│  │              Secure Preload (contextBridge)             │ │
│  │  window.electronAPI = { openApp, captureScreen, ... }  │ │
│  └────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
                              │ IPC / HTTP
                              ▼
┌─────────────────────────────────────────────────────────────┐
│              Next.js Renderer (same as web PWA)             │
│  • Voice pipeline (Web Speech / GLM-ASR websocket)         │
│  • Chat, Memory, KB, Tools, Security, Settings views       │
│  • SSE for streaming responses                              │
└─────────────────────────────────────────────────────────────┘
```

---

## Key Files to Create/Modify

| File | Purpose |
|------|---------|
| `electron/main.ts` | Main process: window, KWS, audio, screen capture, IPC |
| `electron/preload.ts` | Secure bridge: `contextBridge.exposeInMainWorld` |
| `electron/wake-word.ts` | openWakeWord inference loop |
| `electron/audio-capture.ts` | Microphone stream → 16kHz PCM |
| `electron/screen-capture.ts` | `desktopCapturer` + frame encoding |
| `electron/ipc-handlers.ts` | `openApp`, `captureScreen`, `getSystemInfo` |
| `src/app/api/desktop/*` | Desktop-specific API routes (if needed) |
| `forge.config.ts` | Electron Forge config for packaging |
| `.github/workflows/desktop.yml` | CI: build, test, package, release |

---

## Dependencies to Add

```json
{
  "devDependencies": {
    "@electron-forge/cli": "^7.x",
    "@electron-forge/maker-dmg": "^7.x",
    "@electron-forge/maker-squirrel": "^7.x",
    "@electron-forge/maker-deb": "^7.x",
    "@electron-forge/plugin-vite": "^7.x",
    "electron": "^28.x",
    "electron-squirrel-startup": "^1.x"
  },
  "dependencies": {
    "@tensorflow/tfjs-node": "^4.x",
    "openwakeword": "^0.6.x",
    "microphone-stream": "^6.x",
    "node-record-lpcm16": "^1.x",
    "@sentry/electron": "^5.x",
    "@opentelemetry/api": "^1.x",
    "@opentelemetry/sdk-node": "^0.50.x"
  }
}
```

---

## Voice Pipeline (Desktop)

| Phase | Web PWA | Electron Desktop |
|-------|---------|------------------|
| Wake Word | Browser regex on transcript | **openWakeWord** (on-device, always-on) |
| VAD | Silero (WASM) | **Silero (native)** |
| ASR | Web Speech / GLM-ASR WS | **GLM-ASR WebSocket** (better quality) |
| LLM | GLM-4.6 streaming | Same |
| TTS | Browser / GLM TTS | **GLM TTS + local fallback (Piper)** |
| Barge-in | 150ms (JS) | **150ms (native VAD)** |

---

## Security Checklist (Desktop)

- [ ] `contextIsolation: true`, `nodeIntegration: false`
- [ ] `sandbox: true` on renderer
- [ ] CSP: `script-src 'self'; object-src 'none'`
- [ ] IPC validation: allowlist channels, schema validation
- [ ] No `eval` or `new Function` in preload/renderer
- [ ] Mic/camera access only on user gesture
- [ ] Auto-updater: signed releases, HTTPS only
- [ ] Permissions: microphone, screen recording (macOS TCC)

---

## Phase 2 Exit Criteria (Personal Edition)

| Criterion | Target |
|-----------|--------|
| Electron app launches | ✅ Cold start <3s |
| Wake word "Aura" | ✅ p50 detection <50ms, <1% false positive/hr |
| `open_app` works | ✅ Whitelisted apps launch with confirmation |
| Screen vision | ✅ "What's on screen?" → GLM-4.5V answer |
| Voice latency | ✅ p50 ≤1.2s (cloud) |
| Crash-free | ✅ 24h continuous run |
| Packaging | ✅ `.dmg` / `.exe` / `.AppImage` build |
| Auto-update | ✅ Checks GitHub Releases |

---

*Generated: December 2026 | Personal Edition | No payments, unlimited usage*