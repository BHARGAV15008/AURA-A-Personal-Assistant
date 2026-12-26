# Personal AI Assistant: Product Plan & Technical Architecture

## 1. Product direction

### Ambition and an honest comparison

This plan describes a **blueprint**, not a finished assistant, so it is not yet more powerful than Open Ultron or any Maya project. It can become broader by combining cross-device assistance, friendly conversation, coding/project work, research, and carefully permissioned system/network tools. “More powerful” should mean higher task success, better integrations, stronger privacy controls, and safer recovery—not simply more tools or unrestricted access. No assistant can reliably handle literally everything; capabilities depend on models, device permissions, integrations, and current information.

Build a modular assistant that can route a request to the right specialist workflow, explain its plan, use tools only within granted scope, and say when it cannot safely or confidently complete a task. Measure it against real tasks and the chosen Ultron/Maya versions rather than claiming superiority in advance.

### Friendly, collaborative behavior

The assistant should feel warm, direct, and supportive without pretending to be human or replacing professional judgment. Let users choose tone (concise, friendly, coach-like), remember preferences only with user control, ask a focused question when requirements are unclear, and summarize progress/next steps on longer work. For coding and projects, it should collaborate: clarify goals, propose a plan, create or edit files in a workspace, run tests, report what changed, and never claim tests passed unless they actually ran.

### Capability areas (long-term, not all MVP scope)

- **Everyday companion:** conversation, reminders, calendar, notes, summarization, planning, and follow-up tracking.
- **Coding and project building:** explain code, scaffold projects, edit files, run tests/builds in a sandbox, inspect errors, and prepare changes for user review. Require explicit approval before deployment, deleting data, accessing secrets, or changing production systems.
- **ML/data work:** help choose approaches, clean or analyze user-provided data, train/evaluate models in resource-limited workspaces, document assumptions, and track reproducibility. Avoid claiming model quality without evaluation.
- **Research:** search trusted sources, distinguish facts from inference, cite sources, compare evidence, and flag uncertainty or stale information.
- **System administration and troubleshooting:** diagnostics, logs, configuration explanations, and reversible fixes first. Preview commands and explain impact; require confirmation for privileged, destructive, or network-exposed changes.
- **Security work:** defensive learning, hardening, asset inventory, and authorized testing in explicitly scoped environments. Never run scans, exploit attempts, credential access, persistence, or disruptive tests against systems without clear authorization and scope.
- **Network operations:** inspect user-owned network configurations, explain connectivity issues, and suggest safe diagnostic steps. Do not silently change firewall/router settings or probe third-party networks.

### Product promise and approach

**Working concept:** a privacy-first, voice-first personal assistant that works across Android and desktop, combines fast local actions with capable AI, and asks before consequential actions.

**Core promise:** “Tell it what you need; it can understand, plan, and safely act across your devices—with clear control over your data.”

Do not try to ship every feature of Ultron and Maya at once. The differentiator should be **dependable end-to-end tasks across devices**, not a long list of demos.

### Target first users

Start with technically curious Android + Windows users who want voice access to reminders, apps, media, and a capable conversational assistant. Build Hindi/Hinglish support early if that is a priority for your intended users.

### Product principles

- **Local-first, not local-only:** simple commands and sensitive data stay on-device where practical; cloud AI is optional and disclosed.
- **Permission before power:** show exactly what a permission enables; make it revocable.
- **Confirm consequential actions:** sending, deleting, purchasing, sharing, or changing security settings requires a review/confirmation step.
- **Observable:** show when the mic is active, which model is handling a request, what tools will run, and what succeeded or failed.
- **Portable memory:** users can inspect, edit, export, and delete memories.
- **Graceful failure:** if a model, network, or integration is unavailable, explain and offer a safe fallback.

## 2. MVP scope (first useful release)

### Include

1. Android app with text chat and push-to-talk voice.
2. Speech-to-text and text-to-speech, with an interrupt/stop control.
3. Local deterministic actions: time/date, timers, reminders, opening apps, volume, flashlight (where permitted), and media controls.
4. AI chat with a provider interface so a hosted model can be swapped; add one local-model path where device capability permits.
5. Small, explicit tool set: reminders, notes, web search, and calendar read access (calendar only after the user connects/grants access).
6. Tool/action preview and confirmation for any external or destructive operation.
7. Conversation history and user-managed memory controls.
8. Basic settings for voice, language, privacy, provider, and data deletion.

### Defer

- Always-on wake word (battery, permissions, and reliability work).
- Full desktop automation and unrestricted shell access.
- Sending messages or email automatically.
- Screen-reading and accessibility-driven clicking.
- Multi-agent autonomy, continuous background monitoring, smart-home control, and broad integrations.
- Cross-device encrypted sync until the local storage and account-security model is designed.

A good MVP is a trusted assistant for a small number of common tasks, not a general-purpose agent with unrestricted access.

## 3. Roadmap

### Phase 0 — Discovery and risk validation (1–2 weeks)

- Interview 8–12 likely users; rank their top recurring tasks.
- Pick initial platform and language: recommended first target is Android, with Windows companion after core workflows work.
- Test speech recognition, TTS, model latency, and costs on representative low/mid-range devices and network conditions.
- Write the permission, data-retention, and confirmation rules before implementing powerful tools.
- Review current Android/Google Play requirements and each model/provider’s current terms before selecting services.

**Exit gate:** a ranked use-case list, clickable flow, threat model, and measured latency/cost baseline.

### Phase 1 — Android MVP (roughly 6–10 weeks for a small experienced team; longer for a solo beginner)

- Compose app: onboarding, chat, push-to-talk, transcript, settings, history.
- On-device command router for low-risk, deterministic requests.
- Model gateway with one cloud provider and a mock/test provider; keep provider-specific code behind an interface.
- Structured tool calling with typed schemas, validation, permission checks, and confirmation UI.
- Local database for settings, conversations, reminders, and user-approved memories.
- Crash reporting and opt-in, privacy-minimizing diagnostics.

**Exit gate:** users can complete the top 5 tasks reliably; no external action runs without the correct authorization; data deletion works.

### Phase 2 — Reliability and language (3–6 weeks)

- Add Hindi/Hinglish and robust mixed-language recognition if validated by user research.
- Improve barge-in, noise handling, retries, offline behavior, and concise spoken responses.
- Add calendar integration and carefully scoped note/search tools.
- Build automated evaluation set from anonymized or synthetic task examples; measure task completion, false tool calls, latency, and battery impact.

**Exit gate:** target task success and safety metrics are met across a defined device test matrix.

### Phase 3 — Desktop companion (6–10 weeks)

- Windows tray app and local companion service.
- Pair Android and desktop with an explicit, revocable pairing flow.
- Start with allowlisted desktop actions (open app, media, selected folders); no arbitrary shell execution.
- Optional local model runtime, with clear hardware requirements and cloud fallback disabled unless opted in.

**Exit gate:** pairing, authentication, and permissions are tested; desktop tools are allowlisted and auditable.

### Phase 4 — Wake word, richer integrations, sync

- Add opt-in on-device wake word only after battery, false activation, and privacy tests.
- Add messaging/email drafts first; sending requires read-back and explicit confirmation.
- Add end-to-end encrypted sync only after a documented key recovery and multi-device threat model.
- Consider camera/screen understanding only as user-initiated sessions with a persistent visible indicator.

## 4. Suggested architecture

```text
Android UI / voice ──┐
                     ├── Assistant Orchestrator ── Model Gateway ── Cloud or local model
Windows companion ───┘             │
                                   ├── Intent / deterministic command router
                                   ├── Policy & permission engine
                                   ├── Tool registry (typed, allowlisted tools)
                                   ├── Confirmation workflow
                                   ├── Memory and retrieval service
                                   └── Audit/event log (minimal, user-visible)

Platform adapters: Android intents/APIs | Windows allowlisted APIs | calendar/search providers
Storage: encrypted local database first; optional sync service later
Voice pipeline: wake/push-to-talk → ASR → routing/model → response → TTS
```

### Request lifecycle

1. Capture speech only after push-to-talk (initial release); show recording state.
2. Transcribe on-device where practical; otherwise disclose and obtain the appropriate consent.
3. Classify as a deterministic local command, a question, or a tool-using task.
4. Apply policy before model/tool execution: permissions, data sensitivity, allowed tools, and confirmation requirement.
5. For tools, validate structured arguments against schemas; never execute arbitrary model-generated code.
6. Show a preview and ask for confirmation when policy requires it.
7. Execute with least privilege and a timeout; return a factual result or safe error.
8. Store only what is needed; let users inspect and delete history/memory.

### Recommended technology choices

- **Android:** Kotlin, Jetpack Compose, Android platform APIs, Room for local relational data, Android Keystore for encryption keys.
- **Desktop:** start with a small Windows companion in a stack your team can maintain (e.g. .NET or Tauri); expose a narrow authenticated local API rather than unrestricted remote control.
- **Backend:** avoid a mandatory backend in the first prototype if using user-configured provider credentials is viable. For a real multi-user product, use a backend for identity, billing, policy/config distribution, and provider-key protection; do not ship a shared secret in the app.
- **Model gateway:** a small abstraction over providers, with request timeouts, streaming, quotas, model capability metadata, and graceful fallback.
- **Tool interface:** typed JSON input/output schemas, capability labels, risk labels, and platform permission checks.
- **Local model:** make this an optional capability with tested minimum hardware; never promise offline quality without benchmarks.

These are starting choices, not commitments. Validate them against current platform policies, provider terms, team skills, and device benchmarks.

## 5. Safety and security baseline

- Keep API secrets out of source control and client binaries. If the app uses your paid provider account, route calls through a secured backend.
- Use Android Keystore and platform secure storage; encrypt sensitive local data and minimize retention.
- Treat model output, webpages, files, email, and notifications as untrusted input. Tool instructions must come from your app’s policy, not content the model reads.
- Use allowlists and narrow scopes; separate read tools from write tools.
- Require explicit confirmation for send/share/delete/purchase/security changes and other high-impact operations.
- Protect against prompt injection by separating untrusted content from tool authorization and checking every call server-side or in the trusted app layer.
- Provide a one-tap stop/cancel, revoke permissions, clear data, and disconnect device controls.
- Avoid claiming “100% private” or “fully offline” unless the complete data path has been verified.
- For accessibility features, use them only for a clear user-facing purpose, explain their operation, and comply with platform/store policies.

## 6. Core data model (initial)

- `Conversation`: id, created time, title, retention status.
- `Message`: conversation id, role, text/transcript, timestamp, optional tool references.
- `Reminder`: id, text, due time, recurrence, completion status.
- `Memory`: id, user-authored or approved content, source, created time, expiry, editable/deletable status.
- `ToolPermission`: tool id, granted scope, grant time, revocation state.
- `ActionReceipt`: tool id, summarized arguments, confirmation status, outcome, timestamp. Keep sensitive arguments out of logs where possible.

## 7. Metrics that matter

Track product quality, not just chat volume:

- Task completion rate for the top workflows.
- Correct routing rate: local command vs model vs tool.
- Unauthorized or mistaken tool-call rate (target zero for high-impact actions).
- Confirmation acceptance/cancellation rate and user-reported surprises.
- Median and 95th percentile response latency, separately for local and cloud paths.
- Speech recognition correction rate, interruption success, and false wake activations (once wake word exists).
- Battery and data usage.
- Crash-free sessions and integration failure rate.
- User trust: can users explain what was stored, what left the device, and how to delete it?

## 8. Initial team and delivery plan

For a serious MVP: Android engineer, backend/AI engineer, product/design owner, and part-time security/testing support. A solo builder should narrow scope to Android push-to-talk + reminders/notes + one model + safe tool confirmations, and postpone desktop and wake word.

### First 10 concrete actions

1. Choose the exact first user and top three jobs the assistant should do.
2. Confirm Android-first versus desktop-first.
3. Sketch onboarding, voice, action-preview, and memory-control screens.
4. Write a tool inventory with read/write permissions and risk tiers.
5. Build a prototype with push-to-talk and one safe local action.
6. Add a provider interface and mock model for repeatable tests.
7. Add one cloud model and measure actual cost/latency.
8. Implement typed tool calls and a confirmation screen before adding integrations.
9. Test with real users and varied devices/noise/languages.
10. Decide whether to proceed to desktop only after the Android MVP meets reliability and safety gates.

## 9. Voice customization and biometric features

You asked for both selectable custom voices and consent-based voice creation, plus face recognition for verification and opted-in person recognition. Treat these as **separate, opt-in capabilities**, not prerequisites for the first MVP.

### A. Custom assistant voices

**Voice-pack selection (lower risk, implement first):**

- Import or install licensed voice packs that contain the required model/configuration files and metadata; let users preview a short sample and choose the voice.
- Use supported system voices or a vetted TTS provider for the first release. Keep the TTS provider behind an adapter so the voice catalog can change without changing the assistant core.
- Store voice-pack source, license, language, version, and whether audio is processed locally or remotely. Do not treat an arbitrary audio file as automatically usable by a TTS engine.

**Consent-based voice creation (later, higher risk):**

- Only create a synthetic voice from recordings when the speaker has explicitly agreed to voice synthesis and the intended use. For another person’s voice, require documented authorization; do not offer a workflow for cloning public figures, acquaintances, or voices from recordings without permission.
- Make the synthetic nature clear in settings and, where appropriate, in generated audio. Provide deletion of source recordings, derived voice data, and backups; define retention before collecting audio.
- Prefer a reputable, policy-compliant provider or an appropriately licensed on-device model. Verify whether enrollment audio leaves the device, how the provider retains it, and whether generated speech is watermarked or otherwise identifiable.
- Keep a neutral default voice available. Voice selection must not change the assistant’s security identity or authorize actions.

**Voice pipeline:** `selected voice profile → TTS adapter → local or approved provider → playback`. Keep voice enrollment separate from wake-word detection, speaker verification, and assistant speech generation. Never treat “sounds like the owner” as sufficient authorization for a high-impact action.

### B. Face recognition and user recognition

Face recognition can be legally and ethically sensitive. Make it **off by default**, provide clear enrollment and deletion controls, process on-device where feasible, and do not capture or identify bystanders. Camera access should happen only during a clearly indicated, user-initiated session; no hidden or continuous camera monitoring.

- **Device unlock/authentication:** prefer Android’s system `BiometricPrompt` and the device’s supported biometric authenticator. The app should receive an authentication result, not raw face images or reusable biometric templates. Do not build a replacement for system face unlock or use face matching as the only gate for consequential actions.
- **Opted-in person recognition:** if genuinely needed, enroll only consenting users, store protected templates rather than photos where feasible, and match locally. Require a confidence threshold plus an “I’m not sure” path; never infer identity from appearance alone for sensitive decisions. Let each enrolled person revoke consent and delete their template.
- **Liveness and spoof resistance:** any custom verification system would need presentation-attack testing (printed photos, replayed video, masks, lighting, camera variations). Liveness is not a guarantee and should not replace system authentication or explicit confirmation.
- **Fallback:** provide a PIN/passphrase or normal app flow for unsupported devices, poor lighting, accessibility needs, or failed recognition. Do not lock users out of basic assistant functions.
- **Data protections:** document purpose, data flow, retention, encryption, access controls, and deletion. Avoid uploading face images/templates. Obtain specialist privacy/security and jurisdiction-specific legal review before release.

### C. Speaker verification is not face recognition

Keep these distinct in the design:

- **Speech recognition (ASR)** converts speech to text.
- **Wake-word detection** listens for a trigger phrase.
- **Speaker verification** estimates whether a voice matches an enrolled speaker; it can be spoofed and should only be a convenience signal.
- **Face recognition** estimates identity from an image and requires camera consent.
- **System biometric authentication** lets the OS authenticate a user without exposing the biometric to the app.

For the initial release, use push-to-talk and system authentication for protected app access. Add speaker verification or opted-in face recognition only after a clear user need, threat model, measured false-accept/false-reject rates, and deletion/consent flows are in place. For sending, purchases, deletion, or other consequential operations, show the action and require an explicit confirmation even if the user was recognized.

## 10. Decisions to settle before implementation

- Is the first release Android-only, Windows-only, or Android-first with a later desktop companion?
- Is Hindi/Hinglish a launch requirement?
- Will users bring their own model API key, or will the product pay for inference through a backend?
- What are the first three actions the assistant must reliably complete?
- Is this a personal project, open-source tool, or commercial product?

**Recommended default:** Android-first, push-to-talk, English + Hindi/Hinglish if relevant to your audience, local deterministic actions, one model provider, no always-on microphone, no automated sending, and a Windows companion only after the MVP proves useful.
