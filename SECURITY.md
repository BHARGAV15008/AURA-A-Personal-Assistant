# AURA Security & Privacy

This is a single-user, local-first build. Data (SQLite database, memories, KB, profiles, eval runs) stays on your machine unless you configure an external AI provider — in which case prompts/tool context go to that provider as described in `API.md`.

## Identity & access

- **Server-issued biometric sessions**: only `POST /api/auth-gate` `verify-face` (after liveness + descriptor match) and `POST /api/voice-profiles/verify` (after server-side audio scoring + spoken challenge) create sessions. `create-session`/`unlock` are rejected with 403; retired client-feature voice enrollment/verification endpoints return 410.
- **Session storage**: SQLite, 15-minute TTL, factors (`voiceVerified`, `faceVerified`) recorded server-side. Clients send only `x-auth-session`; client-asserted factor headers are ignored. Policy modes: `voice-or-face`, `strict-mfa`, `face-only`, `voice-only`, `disabled`.
- **Voice**: enrollment requires real audio and an explicit consent declaration. Features are extracted server-side (32-D spectral + 64-pt RMS envelope); raw client feature payloads are rejected. Verification uses a single-use 3-word challenge (60 s TTL); when `GROQ_API_KEY` is configured the spoken phrase is transcribed with Whisper and must match. Bands: PASS ≥ 0.72, REVIEW 0.60–0.72; flat-tone penalty. Prototype signal processing — not forensic-grade; production target is ECAPA-TDNN + AASIST anti-spoofing.
- **Face**: MediaPipe landmark descriptor + single-use liveness action (blink / smile / open-mouth, 60 s TTL). Verification requires 6–60 frames spanning ≥ 400 ms with geometry consistency and action detection, plus descriptor cosine ≥ 0.68. Single-frame submissions are rejected.
- **Legacy account auth**: OAuth/OTP/JWT routes remain for compatibility but are not required for personal use.
- **Gate coverage**: middleware protects `POST /api/tools/run`, `POST /api/model-lab/runs`, non-GET `/api/gesture`, `POST /api/workflows/run`, `POST /api/mcp`, `POST /api/tools/sdk`, and non-GET `/api/security/*`. Chat/instant stay open, but Tier 1+ tools and side-effect instant commands require a verified session.

## Rate limits & budget guards

Per-provider model calls are guarded by request timeouts; Model Lab enforces a USD budget cap checked against worst-case cost before each call (with `max_tokens` always capped) and an overall run timeout.

## Prompt-injection defence

Retrieved documents and web results are fenced as data with provenance. Tool plans are restricted to registered tools; output scanning redacts credential-shaped strings before replies and TTS. Target-touching security tools call `requireScope` and refuse out-of-scope work.

## Tool safety & audit

Three permission tiers: T0 silent read/info, T1 confirm-once, T2 confirm-every-time (destructive/shell/desktop). Actions create receipts (`action_receipts`) and tool-call rows; an audit chain records security events. Security connectors carry REAL/SIMULATED badges and fail closed without an active ROE record. Offline lab tools (hashing/JWT/URL-IP/XOR/encodings) are fully local.

## Secrets, redaction & transport

- Provider keys live in `.env.local`, never committed (`.gitignore`) and stripped from Electron packaging.
- `policy.ts` redacts private keys, API tokens, cloud keys, JWTs, bearer tokens, Telegram tokens, labelled secrets/passwords, OTPs, Luhn-valid card numbers and configured env secrets from assistant output, tool results sent to the model, clipboard reads, instant replies and stored Model Lab outputs.
- Security headers (`nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, restrictive `Permissions-Policy`) are set in `next.config.ts`.

## Privacy

- Voice audio is processed for synthesis/transcription or enrollment/verification; reference features and public profile metadata are stored locally in SQLite; audio samples are not retained as recordings by default.
- Memories carry provenance/confidence; "forget this / forget everything about X / reset" removes memory entries. KB documents stay in your local index. Face thumbnails are stored only as enrollment references, not used for matching.
- No telemetry is required; optional Sentry/OpenTelemetry packages are inert without configuration.
