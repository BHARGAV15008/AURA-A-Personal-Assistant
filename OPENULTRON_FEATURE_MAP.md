# OpenUltron → AURA Feature Map

Source of truth: fresh clone of `https://github.com/codeWithNitish01/OpenUltron` (read-only reference, Python backend + Vite/React frontend). AURA is a single-user, local-first Next.js/TypeScript app, so features are ported natively rather than running the Python server alongside.

Legend: **Ported** = working native TS implementation in AURA · **Already in AURA** = equivalent existed before the merge · **Partial / Bridged** = same capability through different mechanisms with some platform limits · **Platform-limited** = OS/device dependent or intentionally omitted for a single-user local build.

## 1. Assistant core, voice & UI

| OpenUltron feature | AURA status | Where / notes |
|---|---|---|
| Neural orb + HUD | **Already in AURA** (upgraded) | `AuraOrb` canvas particle orb, streaming chat, Voice & Vault pipeline |
| Humanoid / Sentinel hologram look | **Ported** | `AuraHumanoid.tsx` rotating point-cloud bust (head, torso, arms, eyes, chest core, projector rings, scan sweep, voice bars, alerts), `AuraCore.tsx` look switcher, `orbStyle` setting, toggle in Chat header, Voice & Vault, Settings and Command Palette |
| Look voice commands ("humanoid mode", "sentinel mode", "back to the orb") | **Ported** | `instant-commands.ts` → `set_look`; `/api/chat` `done.action = { type: 'setLook', look }` |
| Instant commands fast path (~0.1 s, no AI call) | **Ported** | `src/lib/instant-commands.ts` + `POST /api/instant`; `/api/chat` checks before `runAgentLoop`; toggle `instantCommands` in Settings |
| Instant: time / date / system check / lock / screenshot | **Ported** | `time`, `date`, `quickSystemStatus`, `loginctl lock-session`, `grim`/`import` screenshot into `data/screenshots` |
| Instant: volume / mute / play-pause / next / previous | **Ported** | `desktop.ts` media chain: wpctl → pactl → amixer → playerctl |
| Instant: brightness set/up/down | **Ported** | `brightnessctl` get/max/set |
| Instant: open URL / open app (allowlist) | **Ported** | `xdg-open` for http(s) URLs; `gtk-launch` or `.desktop` `Exec=` fallback for real installed apps; unknown names fall through to the AI loop |
| Instant: "what's on my screen" (read screen) | **Ported** | screenshot + `/api/vision` / `screen_look` tool, redacted answer; saves path and degrades gracefully when no vision model answers |
| Instant: clipboard read/write ("what's in my clipboard", "copy X to clipboard") | **Ported** | `wl-paste` / `wl-copy` (Wayland); clipboard reads pass through redaction |
| Instant: Pilot / Vision mode triggers | **Ported** | `pilot_mode` reports real capability list; `vision_mode` opens Voice & Vault camera panel via `action: openView` |
| Instant: "forget my voice" / voice setup | **Ported** | clears `activeVoiceProfileId` / opens Voice & Vault; consent-gated enrollment remains in AURA |
| Wake word "Ultron" / custom wake word | **Partial / Bridged** | AURA wake word is configurable (`Aura` default) via browser continuous SpeechRecognition; wake-word/filler stripping in instant-command matcher accepts `Aura`/`Ultron`. No offline Porcupine/ONNX wake model |
| Offline STT / streaming WebSocket ASR | **Partial (server Whisper + browser)** | `/api/voice/stt` performs real server transcription via Groq Whisper (`whisper-large-v3-turbo`, retries `whisper-large-v3`) and returns an explicit 503 `browser-web-speech` fallback when no provider is configured — no placeholder transcript; live mic uses browser Web Speech API; `/api/voice/asr/ws` (GLM streaming) is still a 501 placeholder; no offline Whisper model is bundled |
| TTS / deep voice / `audio_transcribe` | **Ported (real speech + voice demo cloning)** | `/api/tts` synthesizes real audio: local offline `espeak-ng`/`espeak` WAV (auto-detected on Linux, profile language/tone mapped to voice/speed/pitch) or Groq Orpheus MP3 when `GROQ_TTS_MODEL` is set (English, requires accepting model terms in the Groq console); explicit 503 triggers browser `speechSynthesis` fallback. `src/lib/client-tts.ts` plays server audio everywhere (chat Speak, Voice & Vault, Vision panel) and exposes one shared `stopAllSpeech()` for gesture `stop_speech`/emergency stop. Voice Vault profiles remain RMS-envelope auth prototypes. **Voice demo cloning** (`src/lib/voice-clone.ts`, `/api/voice/clone`, Voice & Vault → Copy / Clone Your Voice Demo) analyzes demo F0/register and maps to a curated neural base voice with a pitch tag (`acoustic-neural-twin`), or uses an ElevenLabs instant clone when `ELEVENLABS_API_KEY` is set (`elevenlabs-instant`); selected clones resolve as `clone:<id>` voice IDs in `/api/tts`. The local acoustic twin is a pitch/register approximation, not a trained neural voice model. `/api/health/live`, `/api/health/ready`, `/api/telemetry` (P50/P95/P99) and `/api/stats/prompt-cache` cover health/observability |
| Ctrl+K Command Palette | **Ported** | `CommandPalette.tsx` (views, instant actions, look switch, inline result panel, keyboard nav), button in AuraShell header, `Ctrl/⌘+K` |
| Chat audio player / speak button | **Ported (real TTS)** | Per-message Speak/Stop plays server `/api/tts` audio (espeak-ng/Groq Orpheus) and falls back to `speechSynthesis`; auto-speak setting drives the same player |
| HUD tour / system pulse / neural orb WebGL | **Partial / Bridged** | AURA has its own HUD shell, live stats, notification bell, task scan panel, AURA orb/humanoid; no separate tour or WebGL orb port |

## 2. Vision

| OpenUltron feature | AURA status | Where / notes |
|---|---|---|
| Vision Mode webcam question-answering | **Ported** | `VisionModePanel.tsx` in Voice & Vault: one JPEG frame per question, never stored; `POST /api/vision` |
| Vision provider fallback chain | **Ported** | Local Ollama (`AURA_VISION_MODEL`, default `qwen3.5:2b`) → NVIDIA `nemotron-3.5-super-vl-120b-a12b` → NVIDIA `nemotron-3-nano-omni-30b-a3b-reasoning` → OpenRouter `nemotron-3.5-super-vl:free` → OpenRouter `gemma-4-26b-a4b-it:free` → Groq Llama-4 Scout; 15 s per provider; ffmpeg downscale to 896 px |
| Hand / object / face tracking overlays (MediaPipe in sandboxed iframe) | **Ported (local assets)** | Vendored MediaPipe Tasks Vision (`@mediapipe/tasks-vision`) with local `/mediapipe/wasm` runtime + `/models/hand_landmarker.task` and `/models/face_landmarker.task`; live 21-point hand skeleton canvas in Gesture Control, 468/478-point face geometry descriptor for real face auth. No CDN, no sandboxed iframe, no simulated overlay |
| Screen look ("read screen", OCR fallback) | **Partial / Bridged** | Screenshot → vision model chain; `tesseract` capability reported but OCR post-processing is not wired (no tesseract on this host). If no vision provider answers, screenshot path is returned |

## 3. Desktop control / Pilot mode

| OpenUltron feature | AURA status | Where / notes |
|---|---|---|
| Pilot mode keyboard typing | **Ported** (host-dependent) | `wtype` via `desktop_action` T2 / `desktopType`; reports unavailable when binary missing |
| Key shortcuts | **Ported** (host-dependent) | `parseKeyCombo` + `wtype -M … -k …` (ctrl/alt/shift/super, F1–F12, named keys) |
| Window list / focus | **Ported** (host-dependent) | `swaymsg -t get_tree` / `[con_id=…] focus` for sway/i3 |
| Open app / URL | **Ported** | `gtk-launch` / `.desktop` entries / `xdg-open`; `open_app` tool upgraded from queue-only to real launch with graceful fallback |
| Media / volume / brightness / clipboard / screenshot / lock | **Ported** | See section 1 + `media_control`, `brightness_control`, `clipboard`, `screen_look` |
| Real mouse click automation (Windows UI Automation, ydotool/xdotool/pyatspi, Python Pilot) | **Ported (host-dependent)** | Native real OS pointer implementation: persistent Sway IPC (`src/lib/sway-ipc.ts`) with `swaymsg seat seat0 cursor set/move/press/release`, `swaymsg` fallback, `xdotool` fallback on X11, graceful unavailable (503 + capability flags) otherwise. Shared helper `src/lib/pointer.ts`; `/api/system/desktop` reports `mouseClick/mouseMove/mouseDrag/mouseScroll` + `pointerBackendHint`. Verified live on this host: sway 1.12 + eDP-1 1920×1080, normalized move/click/drag/scroll/release with 15 s auto-release safety. Windows-only helpers remain unported |
| Desktop capability panel | **Ported** | `GET /api/system/desktop` + Settings card with green/grey capability chips, notes, vision providers, quick instant tests |
| Windows-only helpers (startup registry, clean_temp, installer self-dev) | **Platform-limited** | Not ported; Linux-native equivalents are shell tools/scheduler workflows where relevant |
| Webhooks from phone / WhatsApp / Twilio / Sendblue / BlueBubbles | **Platform-limited** | Single-user local build; only Telegram channel is wired (`/api/channels/telegram`) |

## 4. Safety, approvals, audit

| OpenUltron feature | AURA status | Where / notes |
|---|---|---|
| Output redaction parity (`ultron_safety.redact`) | **Ported** | `policy.ts`: private keys, sk/rk/pk, nvapi-, rm-, AKIA, AIza, ghp/gho/ghu/ghs, github_pat_, xox[abprs]-, Telegram bot tokens, JWTs, Bearer, labelled password/secret/api key, OTP/verification codes, Luhn card numbers, configured env secrets. Applied to final assistant text, every tool result sent to the model, clipboard reads and instant replies |
| Action log / action receipts / undo | **Already in AURA** (extended) | `action_receipts` + audit chain; instant side-effect commands (`media_control`, `brightness_control`, `clipboard_write`, `screenshot`, `screen_look`, `open_url`, `open_app`, `lock`, `voice_forget`) now also create receipts and `tool_calls` rows (feeds 3D graph activity nodes) |
| Approvals queue (pending actions, approve/deny) | **Partial / Bridged** | AURA uses Tier-2 UI confirmation in Chat (`needsTier2Confirm` now also flags key-combo/press and quoted-typing desktop actions), tool tiers (T2 `desktop_action`, `shell_exec`, `run_tests`, `port_scan`), and receipts undo; no separate `/api/approvals` queue UI |
| ROE gate for target-touching security tools | **Already in AURA** | `requireScope` on all target-touching tools; unchanged |
| CSRF / DNS-rebinding protections | **Partial / Bridged** | Local single-user app with same-origin browser calls; no dedicated middleware ported from OpenUltron's FastAPI server |

## 5. Integrations & productivity

| OpenUltron feature | AURA status | Where / notes |
|---|---|---|
| Memory store + retrieval / knowledge search | **Already in AURA** | Living memory network, hybrid KB RAG, citations, memory extraction |
| Wake word "remember that…" memory writes | **Already in AURA** | Memory extraction + `remember_fact` / `recall_memory` |
| Weather / web search / reminders / morning brief | **Already in AURA** | `weather`, `web_search`, `set_reminder` + scheduler tasks, `morning_brief` tool/workflow |
| Google Calendar / Gmail read, draft, send (explicit yes) | **Platform-limited** | No OAuth connectors ported; no Gmail tool exists so no unsafe email send path. Morning brief / Telegram cover notification side |
| Research reports | **Already in AURA** | `researcher` mode, `arxiv_search`, `dataset_search`, `deep-research` workflow |
| Agents (spawn/send/list/kill) | **Already in AURA** | Agent jobs API/UI with mock local workers + scheduler; no separate Python sub-agent runtime |
| Browser automation tools (axtree, navigate, click, type, extract, screenshot) | **Platform-limited** | AURA has `fetch_url` / `http_request` / `web_search` for fetching and citations; no Playwright/CDP browser-control tools ported |
| Code interpreter / Docker shell / REPL / apply_patch | **Partial / Bridged** | AURA has `file_read/write/list`, `shell_exec` (T2), `repo_scan`, `code_review`, `run_tests`, `secret_scan`, developer/aiml modes; no Docker-managed Python interpreter sandbox or patch-apply tool |
| Queue action / pending actions | **Partial / Bridged** | Scheduler tasks (`/api/tasks`) + agent jobs + tiered tools cover queued work; no dedicated "queue_action" tool |
| Digest / audio digest / digest history | **Partial / Bridged** | `morning_brief`, workflows, Telegram, Dashboard refresh/tick/brief actions; no audio digest pipeline |
| Cost comparison / energy dashboard / trace debugger / analytics | **Partial / Bridged** | AURA Dashboard aggregates ops snapshots, tool calls, agent/task runs, graph activity; **Model Lab** adds local model/prompt eval runs with latency, token and estimated USD cost comparison across providers (see section 13); no energy dashboard or trace debugger |
| Knowledge graph add/query/neighbors | **Partial / Bridged** | AURA memory nodes (provenance + confidence) + 3D system/activity graph; not a triple-store entity/relation KG |
| Connectors list/connect/OAuth/sync | **Partial / Bridged** | Telegram channel wired; other connectors not ported (see API.md security connectors for ROE-gated cyber adapters) |
| WhatsApp / Twilio / phone pairing / shared history | **Platform-limited** | Single-user local build; chat history is already shared in local SQLite sessions across text + voice (`default`, `voice`) |
| `ultron` CLI (agents/skills/presets/memory/evals/learning/traces/bench) | **Platform-limited** | Not ported as a separate Python CLI; AURA exposes HTTP APIs/UI. Safe expression custom tools and workflows cover extensibility |
| Self-dev / self-modifying code installer | **Platform-limited** | Intentionally not ported (safety); OpenUltron self-dev triggers are omitted rather than bridged |
| Image generation | **Partial / Bridged** | Not a built-in AURA tool; can be added via custom HTTP tool |
| Live webcam MediaPipe gestures | **Ported** | Real local MediaPipe hand landmark model + background runtime; see section 2 and section 10 |

## 7. File System & 3D Visualization

| OpenUltron feature | AURA status | Where / notes |
|---|---|---|
| Scan PC files / folders | **Ported** | `src/lib/filesystem.ts` + `fs_scan_directory` tool; recursive scan with depth limit, safe paths only |
| 3D file system visualization | **Ported** | `FileSystem3D.tsx` canvas 3D view with scan-line animation, folder/file nodes, zoom, pan, hover inspect |
| Open folder → 3D pop-up | **Ported** | `FileSystemView.tsx` with Canvas 3D / List toggle, folder navigation, file preview modal |
| Create / delete folders & files | **Ported** | `fs_create_folder`, `fs_delete_item` (T2, confirmation required) |
| Read file contents | **Ported** | `fs_open_file` (T1, max 2 MB, text files only) |
| List accessible roots | **Ported** | `fs_list_roots` (T0) — home, workspace, /tmp |
| Scan animation | **Ported** | Animated scanning line sweeps through 3D nodes; nodes pulse when scanned |
| Gesture-like folder handling | **Ported** | Click folder to drill in, click file to preview, hover to inspect; keyboard-free mouse interaction |
| Safe path restrictions | **Ported** | Blocked: /etc, /root, /proc, /sys, /boot, /usr, /bin, /sbin, /lib, /lib64, /dev; allowed: home, workspace, /tmp |
| 3D System Constellation visual FX | **Ported (enhanced)** | `SystemGraph3D.tsx` + `system-graph/{draw,canvas-links,canvas-nodes}.ts`: drifting nebula clouds, parallax starfield, rotating radar sweep, host-core aura with expanding ripples + counter-rotating rings, comet beads on orbit rings, running highlight pulses on layer sectors, tapered glowing links, energy dash flow on critical links, trail particles, breathing node halos, rotating group ticks, spawn-burst rays for new nodes. Controls: FX toggle, fullscreen (`requestFullscreen`), orbit, labels, zoom, reset |

## 8. Voice & Face Biometric Authentication

| OpenUltron feature | AURA status | Where / notes |
|---|---|---|
| Voice enrollment & verification | **Ported (hardened)** | `src/lib/voiceprint.ts` + `/api/voice-profiles` (audio upload only, server-side feature extraction: 32-D spectral voiceprint — 12 MFCC means/stds + centroid/flatness/ZCR/rolloff stats — + 64-pt RMS rhythm envelope) and `/api/voice-profiles/challenge` + `/api/voice-profiles/verify` (single-use 3-word spoken challenge). When Groq Whisper is configured the spoken phrase is transcribed server-side and must match (`transcriptVerified`); raw client-computed feature payloads are rejected with 400 and legacy `/api/auth-gate` `enroll-voice`/`verify-voice` actions are retired with 410 |
| Face enrollment & verification | **Ported (hardened with liveness)** | `POST /api/auth-gate` actions `enroll-face`, `face-challenge`, `verify-face`; MediaPipe Face Landmarker 40-D craniofacial descriptor cosine similarity (threshold 0.68) **plus** a single-use random liveness action (`blink`/`smile`/`open-mouth`) detected from blendshape scores over ≥ 6 live frames spanning ≥ 400 ms, with geometry-consistency and static/replay rejection; single-frame descriptor verification is rejected with 400; `appearancePatch` is stored only as an enrollment reference thumbnail (validated base64 image) and explicitly not used for matching |
| Voice + Face policy modes | **Ported** | `voice-or-face`, `strict-mfa`, `face-only`, `voice-only`, `disabled` |
| Lock/unlock session | **Ported (hardened)** | `POST /api/auth-gate` with `action: lock` locks an existing session; client-side `unlock` and `create-session` are rejected with 403 — sessions are issued only by `/api/auth-gate` `verify-face` (liveness + match) or `/api/voice-profiles/verify` (audio challenge) after a real match, and locked sessions must re-verify |
| Auth audit log | **Ported** | `auth_audit_logs` table records all grant/deny decisions |
| HTTP 403 middleware | **Ported (hardened)** | `src/middleware.ts` blocks unauthenticated `/api/tools/run`, `/api/model-lab/runs` POST, gesture mutations, `/api/workflows/run`, `/api/mcp` POST, `/api/tools/sdk` POST and `/api/security/*` mutations using only the server-side session row (`x-auth-session`); chat/instant Tier 1+ tools and side-effect instant commands are also blocked without a verified session |
| Biometric profile management | **Ported** | Enroll, list, delete voice and face profiles via API |
| Session TTL | **Ported** | 15-minute default session expiry with auto-cleanup |

## 9. Direct OS App Launcher

| OpenUltron feature | AURA status | Where / notes |
|---|---|---|
| Launch apps by name | **Ported** | `os_app_launcher` tool with `action: open` → `launchApp()` via desktop bridge |
| Close apps | **Ported** | `os_app_launcher` with `action: close` → `pkill -f <app>` |
| Volume up/down/mute/unmute | **Ported** | `os_app_launcher` via `pactl` set-sink-volume/set-sink-mute |
| Take screenshot | **Ported** | `os_app_launcher` with `action: screenshot` → `takeScreenshot()` |
| Open folders | **Ported** | `os_app_launcher` with `action: open_folder` → `openUrl()` or `launchApp()` |
| Voice-triggered app launch | **Ported** | `"open thunar"`, `"open terminal"`, `"close vlc"`, `"increase volume"`, `"take screenshot"` detected in `detectLocalToolPlan()` |

## 10. Gesture Control & Hand Gestures (39 Mapped Gestures)

| OpenUltron feature | AURA status | Where / notes |
|---|---|---|
| Gesture control tab | **Ported (real runtime)** | `GestureControlView.tsx` + always-mounted `GestureRuntimeProvider.tsx` in `AuraShell`; local MediaPipe Hand Landmarker runs in background across view switches; live skeleton overlay, telemetry, HUD, history, pointer diagnostics/tests and editable mappings |
| Gesture symbols & micro-demos | **Ported** | `GestureVisuals.tsx` renders a custom hand-pose SVG symbol (per-finger extended/curled/pinch geometry) plus a small animated demo for all 39 gestures — shown in every mapping-table row and enlarged in the edit modal; `tests/gesture-visuals.test.tsx` verifies all mappings render |
| Single hand gestures (22) | **Ported** | open_hand, pointing, pinch, pinch_in, pinch_out, fist, peace, drag, thumb_zoom_in, thumb_zoom_out, two_finger_cursor, two_finger_click, three_finger_cursor, wave_left, wave_right, grab_release, ok_sign, rock_sign, call_me_sign, thumb_up, thumb_down, peace_reverse |
| Both hand gestures (17) | **Ported** | two_hand, two_hand_zoom, two_hand_scroll, two_hand_click, clap_single, clap_double, palm_open, both_fists, both_peace, both_thumbs_up, both_thumbs_down, both_index, i_love_you, palm_fist_stop, clap_rhythm, snap_fingers, prayer_hands |
| Thumb + finger / pinch zoom | **Ported** | Pinch spread = zoom in, pinch close = zoom out by default (`invertPinchZoom` setting or remapping flips it); doubles as AURA graph zoom via `aura:zoom` + OS zoom via `wtype`; hold steady pinch = context menu; two open hands spread/close also zoom |
| 2-3 finger cursor control | **Ported** | one-finger index = cursor, two fingers together = precision cursor, three fingers = fast cursor, both index fingers = two-hand midpoint cursor; active region + smoothing + sensitivity, mirrored by default |
| Real cursor movement | **Ported** | Engine emits coalesced (~30 Hz) normalized cursor positions → `POST /api/gesture` `pointer_move` → Sway IPC/swaymsg/xdotool moves the actual OS pointer (no fake page overlay cursor) |
| Click / two-finger click | **Ported** | Single hand two-finger tap (thumb touch, 430 ms cooldown) → real left click; both hands pinch → two-hand click; pinch hold → real right click/context menu |
| Drag and drop | **Ported** | Fist (muththi) held 70 ms while cursor active → real left-button press; fist movement drags pointer; open palm (or hand lost >620 ms / stop) releases drop; safety `pointer_release_all` on stop/pagehide/unmount |
| Scroll / two-hand control | **Ported** | Both open palms move up/down → wheel scroll; two-hand zoom, two-hand click, two-hand cursor; per-action confidence thresholds |
| Wave left/right | **Ported** | Open-hand swipe tracked over 460 ms → prev/next tab or window |
| Clap detection (background) | **Ported** | Web Audio RMS transient + adaptive noise floor in shared provider; single clap toggles Voice listen mode, double clap toggles running-process nodes in 3D graph + System Control process panel and persists state for unmounted views |
| Face authentication | **Ported (real + liveness)** | Live camera → MediaPipe Face Landmarker (468/478 landmarks, blendshapes enabled) → 40-D z-scored craniofacial descriptor (`src/lib/face-descriptor.ts`). Enrollment: `enroll-face`. Verification: request random `face-challenge` (blink / smile / open-mouth), capture ~2.6 s of frames with blendshape scores, submit `verify-face` with `challengeToken` + `frames[]`; server enforces static/replay rejection, geometry consistency, the requested action and descriptor cosine ≥ 0.68, then issues the server-side session itself. No `Math.random()` auth, no single-frame descriptor unlock, no client-asserted session creation; required before gesture/clap/pointer actions execute |
| Gesture command mapping | **Ported** | All 39 gestures have editable allow-listed command, enable flag, confidence threshold and description; persisted in `localStorage` (`aura.gesture.mappings.v2`) and applied live to engine |
| Runtime settings | **Ported** | Mirror, smoothing, sensitivity, invert pinch zoom, clap enabled, background HUD; persisted in `localStorage` (`aura.gesture.settings.v2`); auth gate always enforced server-side |
| Background execution | **Ported** | Provider stays mounted in AuraShell; rAF loop while visible + interval fallback when hidden; all triggered actions dispatch server-side `/api/gesture` commands; local UI commands use CustomEvents (`aura:zoom`, `aura:graph:toggle-process-nodes`, `aura:system:toggle-processes`, `aura:voice:toggle-listen`, `aura:voice:stop`); browser-hidden-tab throttling documented honestly |
| Performance optimization | **Ported** | Local WASM/model files, GPU delegate with CPU fallback, 30 fps rAF detection cap, coalesced pointer requests, shared camera stream between previews, background poll gated on auth session, 1200 ms graph cache |

## 7. Desktop Windows (Live OS Scan) — EMBEDDED, NO SEPARATE NAV ITEM

File System and Window management are not separate sidebar items. System Control is rendered below Gesture Control in the Gesture tab (double-clap toggles its process panel); orphaned `FileSystemView`, `WindowsView`, and `Windows3D` components were removed. The underlying tools (`list_running_windows`, `list_running_windows_by_app`, `list_running_processes`, `desktop_action`) remain available via API and chat.

## 7b. Desktop Packaging (Electron)

| Item | Status | Notes |
|---|---|---|
| Next.js standalone build | **Working** | `next.config.ts` uses `output: 'standalone'` (the app is API-heavy, so static `out/` export is not viable). `outputFileTracingExcludes` keeps docs, tests, local data, `.env*` and source out of `.next/standalone`. |
| Main/preload bundle | **Working** | `scripts/build-electron.mjs` bundles `electron/main.ts` + `preload.ts` to `dist-electron/` with esbuild and copies ONNX wake-word models + icon. |
| Packaged server launch | **Working (host Node required)** | `electron/main.ts` spawns `resources/standalone/server.js` on a free loopback port with `AURA_DB_PATH` under Electron `userData`; requires host Node.js >= 22.5 (`AURA_NODE_BIN` override) because Next standalone needs `node:sqlite`. `AURA_URL` overrides to connect to an existing server. |
| Icons / makers | **Present** | Generated `public/icon.svg|png|ico|icns`, `installer.gif`, `dmg-background.png`; Forge Squirrel/DMG/Deb makers configured. `npm run electron:build` runs `build → electron:prepare → electron:build-main → electron-forge package`. |
| Renderer permissions | **Restricted** | Only the app's own origin is granted media, display-capture, clipboard, fullscreen and notifications; all other permissions denied. |
| Stale app stubs | **Removed** | Old `apps/desktop` Electron 33 stub + Python wake-word helper removed; the root `electron/` shell is the single desktop implementation. `apps/mobile` and `apps/homebox` remain experimental. |

## 11. Professional Domain Tools (30 tools)

| Domain | Tools | Where / notes |
|---|---|---|
| System/Process/Network Control (15) | ps_list, ps_kill, ps_pause, ps_resume, net_ifconfig, net_routes, net_connections, net_ping, net_traceroute, net_port_check, sys_info, sys_services, sys_disk, sys_mounts, sys_dmesg | `src/lib/pro-tools.ts` — spawn-based (no shell strings), ROE-gated for external targets |
| Researcher / AI-ML (3) | huggingface_search, training_calculator, code_review_advanced | HF Hub API with downloads/likes/tags; GPU training time/cost/FLOPs estimator (A100/H100/V100); deep static analysis with severity + line numbers |
| Cybersecurity / Forensics (7) | whois_lookup, file_hash, file_entropy, strings_extract, log_analyze_advanced, password_strength, hash_identify | WHOIS/RDAP; md5/sha1/sha256/sha512; Shannon entropy; printable ASCII extraction; log pattern matching; offline password audit; hash algorithm identification |
| Monitoring (5) | sys_cpu, sys_mem, sys_load, sys_uptime, net_bandwidth | Live CPU % per core, memory bytes, 1/5/15 min load avg, uptime, interface bytes/bits per second via /proc/net/dev sampling |

All pro tools are protected by the biometric auth middleware (HTTP 403 without a verified voice/face session) and are voice-triggerable through chat plan detection ("show running processes", "network interfaces", "disk usage", "cpu usage", "whois example.com", "hash identify", etc.).

Client wiring (`src/lib/client-auth.ts`): a passing voice verification (`/api/voice-profiles/verify`, server-side audio analysis) or liveness-verified face verification (`/api/auth-gate` `face-challenge` → multi-frame capture → `verify-face`) returns a server-issued session that is stored in `localStorage`; protected tool/gesture/instant/MCP/security calls attach only `x-auth-session` (no client factor flags), and shell background polling only starts once a session exists.

## 12. Specialist Agent Modes (10)

| Specialist | Mode id | Instruction highlights | Plan routing / tools |
|---|---|---|---|
| General Companion | `general` | Daily assistant, memory, smart home, research | default |
| Coding / Senior Software Engineer | `developer` | Architecture, production code, reviews, tests, file paths, verify commands | code_review_advanced, repo_scan, code_review, run_tests, file tools |
| Researcher | `researcher` | Evidence synthesis, citations, baselines, datasets, uncertainty | arxiv_search, dataset_search, huggingface_search |
| AI/ML Engineer | `aiml` | Datasets, metrics, training/eval/deploy, leakage, cost/latency | huggingface_search, training_calculator, arxiv_search, code_review_advanced |
| Project Lead / TPM | `projects` | Scope, milestones, owners, dependencies, RAID, next actions | task/memory tools + research |
| Cybersecurity & Ethical Hacking | `security` | ROE-gated authorized security engineering, PTES/OWASP/MITRE/NIST | full security tool suite incl. pro tools |
| Penetration Tester | `pentest` | Authorized PTES workflow, evidence + CVSS-style impact + remediation | check_scope mandatory; recon/enumeration/port/network tools; target recon plan auto-adds check_scope + dns_recon |
| Monitoring & Observability (SRE) | `monitoring` | Host health correlation: CPU, memory, load, disk, network, processes | sys_info, sys_cpu, sys_mem, sys_load, sys_uptime, sys_disk, sys_services, sys_dmesg, net_*; "health check"/"status" fallback gathers sys_info + sys_cpu + sys_mem + sys_load |
| Digital Forensics & IR | `forensics` | Evidence integrity, order of volatility, chain of custody, timeline | file_hash, file_entropy, strings_extract, log_analyze_advanced, hash_identify, ROE-gated live response |
| Ethical Hacking (defensive) | `ethicalhacking` | OWASP/MITRE-based defensive analysis, safe lab reproductions, ROE-gated | check_scope/dns_recon recon plan; passive + static tools, threat_model, pentest_plan |

All 10 modes are available in the Chat "Agent" strip, Settings dropdown, and `PUT/POST /api/settings`; security-like modes (`security`, `pentest`, `forensics`, `ethicalhacking`) prefer the security provider order. Simple greetings and `<mode> status check` messages are answered deterministically without an AI request, with mode-specific hints.

## 13. Model Lab (local AI/ML evaluation harness)

Personal, local-first prompt/model evaluation workspace (`src/lib/model-lab.ts`, `ModelLabView.tsx`, `/api/model-lab*`, SQLite `eval_suites` + `eval_runs`). Designed for small AI/ML startups testing prompt and model changes before shipping. No billing, multi-tenancy or hosted storage.

| Capability | Status | Notes |
|---|---|---|
| Eval suites & cases | **Working** | Named suites with shared system prompt and up to 30 cases; deterministic assertions `contains` / `exact` / `regex` (+ case-sensitivity) or `none` (non-empty) with forbidden phrases `mustNotContain`; starter suite seeded |
| Multi-provider runs | **Working** | Runs against every configured OpenAI-compatible endpoint resolved via `resolveAiEndpoints()` — Groq, NVIDIA, Anthropic-compatible gateway, GLM, OpenAI, Gemini, OpenRouter, local Ollama — with explicit provider/model targets (max 5) |
| Metrics | **Working** | Pass rate, per-case pass/fail reason, provider errors, latency, prompt/completion tokens (`usage` or estimated), estimated USD cost from a built-in pricing table with configurable fallback rates for unknown models (flagged `pricingFallbackUsed`) |
| Budget & safety | **Working** | USD budget cap checked against worst-case estimated token cost before each call; 20 s per-call timeout; overall run time limit (default 180 s); partial results persisted; outputs/errors redacted before storage; Tier-1 `eval_run_suite` tool and `POST /api/model-lab/runs` require a verified voice/face session |
| Run history & regression compare | **Working** | Runs persisted in SQLite; compare two runs for pass-rate, latency, token and cost deltas plus per-case `improved` / `regressed` / `unchanged` / `added` / `removed`; stable case IDs survive suite edits |
| Export | **Working** | Markdown report and JSON download via `/api/model-lab/runs?id=&format=markdown\|json` |
| UI & chat tools | **Working** | Sidebar **Model Lab** view (suite editor, target selection, budget, run detail, compare, downloads, "open Voice & Vault" prompt on 403); tools `eval_list_suites` (T0), `eval_run_suite` (T1), `eval_compare_runs` (T0) plus deterministic plan phrases like "list eval suites" / "run the starter eval suite" |
| Env knobs | **Documented** | `MODEL_LAB_DEFAULT_BUDGET_USD` (0.5), `MODEL_LAB_RUN_TIMEOUT_MS` (180000), `MODEL_LAB_ASSUMED_MAX_TOKENS` (512), `MODEL_LAB_FALLBACK_PRICE_IN_PER_M` (0.5), `MODEL_LAB_FALLBACK_PRICE_OUT_PER_M` (1.5) |

## 6. Verification snapshot

- `npm run typecheck` — clean
- `npm run lint` — 0 errors (ESLint 10 flat config, `eslint-config-next`)
- `npm run test` — 28 test files / 140 tests passing (incl. `tests/model-lab.test.ts`, `tests/swarm-arsenal.test.ts`, `tests/voice-catalog.test.ts`, `tests/conversation-sync.test.ts` covering behavior switching, voice demo cloning and health/telemetry, plus coverage for Sway IPC/pointer backends, custom tools, workflows, filesystem safety, LLM failover, clap detector and gesture config)
- `npm run build` — clean (`output: 'standalone'`; `.next/standalone` runs from an external cwd with `AURA_DB_PATH`) 
- Tool registry count: **252** descriptors — 91 core chat tools (88 prior incl. 30 professional domain tools from `src/lib/pro-tools.ts` + 3 Model Lab eval tools) + 161 local read-only Cyber/AI-ML arsenal tools; only the 91 core tools are sent to the chat model
- Model Lab endpoints: `GET /api/model-lab`, `GET/POST/PATCH/DELETE /api/model-lab/suites`, `GET/POST /api/model-lab/runs` (POST gated by biometric middleware; GET includes detail/compare/markdown/JSON export); new sidebar view **Model Lab**
- Professional domain tools (30 new):
  - **System/Process/Network (15):** ps_list, ps_kill, ps_pause, ps_resume, net_ifconfig, net_routes, net_connections, net_ping, net_traceroute, net_port_check, sys_info, sys_services, sys_disk, sys_mounts, sys_dmesg
  - **Researcher/AI-ML (3):** huggingface_search, training_calculator, code_review_advanced
  - **Cybersecurity/Forensics (7):** whois_lookup, file_hash, file_entropy, strings_extract, log_analyze_advanced, password_strength, hash_identify
  - **Monitoring (5):** sys_cpu, sys_mem, sys_load, sys_uptime, net_bandwidth
- Specialist agent modes: **10** (`general`, `developer`, `researcher`, `aiml`, `projects`, `security`, `pentest`, `monitoring`, `forensics`, `ethicalhacking`) — dedicated persona prompts, UI strip, settings validation, mode-aware plan routing
- 3D visualisation FX: nebula, radar sweep, core aura, orbit comets, sector pulses, link glow/energy dash, trail particles, spawn bursts, FX toggle, fullscreen
- Auth gate client wiring: `src/lib/client-auth.ts`; verification creates session + headers; background poll waits for session; `/api/tools/run` 200 with session, 403 without
- Live verification: `sys_info`, `sys_cpu`, `sys_mem`, `ps_list`, `net_connections`, `net_ifconfig`, `password_strength`, `hash_identify`, `sys_disk`, `training_calculator`, `sys_uptime`, `sys_services` all returned `ok: true`; monitoring mode "health check" ran CPU/mem/load/uptime/disk/process plans and produced a live snapshot reply
- New endpoints: `GET/POST/DELETE /api/auth-gate` (face enrollment, face liveness challenge + verify, session lock/status) and `/api/voice-profiles` + `/challenge` + `/verify` (audio-based voiceprint enrollment + challenge-response verification)
- New settings: `orbStyle` (`orb` | `humanoid`), `instantCommands` (boolean), `autoFocusWindows` (boolean), `fullscreenMode` (boolean)
- New views: `ModelLabView` (Model Lab eval/compare/export workspace in sidebar) and `GestureControlView` (Gesture Control tab in sidebar, 39 gestures)
- Background polling: 5s interval for windows + processes (only when biometric session exists)
- Auth middleware: HTTP 403 on unauthenticated tool/gesture execution
- Docs updated: `API.md`, `OPENULTRON_FEATURE_MAP.md`; dev server smoke-tested with fresh console (no 403/404/500 after adding `src/app/icon.svg` favicon)
