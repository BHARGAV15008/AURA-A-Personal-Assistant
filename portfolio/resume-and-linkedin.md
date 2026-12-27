# Resume & LinkedIn Copy

All placeholders (`Bhargav Jani`, `cyberspaceguardians@gmail.com`, `[City, Country]`, `[LinkedIn URL]`, `https://github.com/BHARGAV15008`, `[Portfolio URL]`, `https://github.com/BHARGAV15008/AURA-A-Personal-Assistant`, `[Demo Video URL]`) must be replaced before sending.

Security-role variants (Security Engineer, Pen Tester, Network/SysAdmin, SOC) are in [`security-track.md`](security-track.md).

---

## 1. Resume summary variants (pick ONE per application)

**A. AI / LLM Engineer**
> AI application engineer who ships complete, production-shaped LLM products: agent tool loops, multi-provider failover, deterministic evaluation with cost bounds, and voice/vision biometric auth. Built AURA, a local-first personal assistant (Next.js/TypeScript/SQLite/Electron) with 252 tools (91 core + 161 Cyber/AI-ML arsenal), 68 API routes, a 40-scenario benchmark, and 138 automated tests.

**B. Full-Stack / Next.js Developer**
> Full-stack TypeScript engineer (Next.js App Router, React 19, SQLite, Electron, Docker) building local-first software with real systems integration. Delivered a 68-route assistant platform with streaming SSE chat, 3D visualisation, gesture-controlled OS automation, and a desktop packaging pipeline; 138 tests passing, clean build and lint.

**C. Technical Founder / Founding Engineer**
> Technical founder-engineer who takes ambiguous AI product ideas to working, measurable systems. Built AURA end to end — agent runtime, eval harness with budget controls, privacy-first biometric gate, and packaging — while documenting limitations honestly and shipping through a 138-test regression gate.

**D. AI Automation / Solutions Engineer**
> Solutions-minded builder who turns language models into reliable business tools: tool calling with permission tiers, human confirmation, evals that measure quality and cost, and integrations that degrade gracefully when services are unavailable. Comfortable owning architecture, delivery, and documentation.

---

## 2. Project entry — AURA (use on resume under Projects or Experience)

**AURA — Autonomous Universal Reasoning Assistant** · Bhargav Jani · [Dates] · https://github.com/BHARGAV15008/AURA-A-Personal-Assistant · [Demo Video URL]
*Next.js 16, React 19, TypeScript, SQLite, Electron, MediaPipe, Vitest, Docker*

**Choose 4–6 bullets per application (tailor to the job description):**

**Agent / LLM (AI roles):**
- Built a streaming SSE chat agent with multi-iteration tool calling, deterministic instant-command routing, provider failover across 8 OpenAI-compatible providers, and persona/specialist modes for 10 domains.
- Designed a **Model Lab** evaluation workbench: suites with deterministic assertions, multi-provider runs, worst-case USD budget checks before every provider call, per-call/overall timeouts, redacted result storage, regression compare, and Markdown/JSON export.
- Implemented tiered tool permissions (252 descriptors: 91 core across Tier 0/1/2 + 161 read-only Cyber/AI-ML arsenal tools), a strict allow-listed expression language for custom tools (no `eval`/`new Function`), and a RAG pipeline combining saved memory, global memory, knowledge base citations, and web search.
- Built a deterministic 50-agent grouped swarm engine (11 domain groups) that runs real local tool bindings concurrently, persists missions in SQLite, and exports grouped Markdown reports — without invoking a cloud LLM planner; unmapped/skipped bindings are reported honestly.
- Added a workflow engine with cron-like/ISO scheduling, template rendering (including nested paths and array indexes), per-step error propagation, run history, and notifications.

**Full-stack / platform:**
- Architected a 68-route Next.js App Router application with 14 views, streaming chat, 3D system visualisation (running-process nodes only), command palette, and persistent SQLite storage via built-in `node:sqlite`.
- Implemented real OS automation (Sway IPC Unix-socket client, `swaymsg`/`xdotool`/`wtype`/`grim`/`wl-copy` capability probing) with graceful degradation and a Web Audio adaptive double-clap detector.
- Packaged for delivery: Next.js `standalone` build, Electron main/preload bundling with a loopback-only server spawn, and a multi-stage Docker image running as an unprivileged user with a persistent volume.
- Wrote **28 Vitest files / 138 tests** covering IPC framing, pointer backends, auth bypass attempts, ROE refusal, filesystem path safety, custom tools, workflows, and LLM failover; maintained a 40/40 scenario benchmark and zero lint errors.

**Security-flavoured (see `security-track.md` for full detail):**
- Designed a server-issued biometric session gate (voiceprint + multi-frame face liveness) enforced by middleware; retired client-asserted auth headers and session-creation endpoints; added regression tests for spoofing attempts.
- Added fail-closed Rules-of-Engagement scoping for target-touching tools, REAL/SIMULATED execution labels, an audit chain, and output/tool-result redaction before display, speech, and storage.

**Founder / product:**
- Shipped a complete local-first personal AI assistant from zero: product spec, architecture, security model, packaging, documentation, and launch assets; documented limitations honestly and prioritised privacy as the core differentiator.
- Built a repeatable assessment loop (Model Lab + regression gate) so prompt/model changes are evaluated for quality, latency, and cost before being trusted.

**Short 2-line version (for space-limited resumes):**
> Built AURA, a local-first AI assistant in Next.js/TypeScript with a streaming tool-calling agent, 252 tiered tool descriptors (91 core + 161 Cyber/AI-ML arsenal), and a built-in LLM evaluation lab with budget/timeout controls. Implemented server-issued voice/face biometric sessions, real OS automation over Sway IPC with fallbacks, Electron/Docker packaging, and 138 passing tests.

---

## 3. Skills section

Copy only what you can genuinely defend in an interview:

- **Languages:** TypeScript (strict), JavaScript, SQL, Python (if applicable), Bash, HTML/CSS
- **Frontend:** React 19, Next.js 16 App Router, Tailwind CSS 4, streaming SSE, Three.js ecosystem, MediaPipe Tasks Vision
- **Backend:** Node.js 22.5+, Route Handlers, SQLite (`node:sqlite`), REST APIs, middleware auth, Unix-socket IPC
- **AI / LLM:** tool-calling agents, prompt design, provider failover, RAG, model evaluation, latency/cost budgets, speech pipeline (Whisper STT, Orpheus/espeak TTS)
- **Security:** server-issued sessions, biometric verification + liveness, ROE gating, RBAC-style tool tiers, secret redaction, audit logging, deterministic expression sandboxing
- **DevOps / Packaging:** Electron 28 + electron-forge, esbuild, Docker multi-stage, GitHub Actions CI, ESLint 10 flat config, Vitest
- **Practices:** testing pyramid, dead-code cleanup, documentation-as-code, graceful degradation, threat modelling

---

## 4. LinkedIn profile update

### Headline options (pick one, ≤ 220 chars)
- AI / LLM Engineer · Built a local-first AI assistant with tool-calling agents, eval lab, and voice+face auth · Next.js · TypeScript · SQLite
- Full-Stack AI Engineer (Next.js / TypeScript) · shipping local-first assistants, desktop apps, and LLM evaluation tools
- Technical Founder · Local-first AI assistants · Agentic tool use, evals, privacy-first biometrics
- AI Automation Engineer · LLM agents, tool calling, evaluations & internal tools for growing teams

### About section — long version
> I build AI systems that do real work — and prove it with measurements.
>
> Most recently I designed and built **AURA**, a local-first personal AI assistant that runs entirely on your own machine. It combines:
> • a streaming agent loop with 252 tiered tool descriptors — 91 core across read-only → confirm-once → confirm-every-time plus 161 read-only Cyber/AI-ML arsenal tools
> • real OS control and gesture tracking (Sway IPC pointer backend, MediaPipe hand models, adaptive double-clap detection)
> • a server-issued biometric gate (voiceprint + multi-frame face liveness) protecting every side-effecting action
> • a built-in **Model Lab** that evaluates prompts/models across providers for quality, latency, token usage and cost — with hard budget caps and regression compare
>
> Stack: Next.js 16, React 19, TypeScript, SQLite, Electron, Docker, Vitest. The project ships with 28 test files / 138 tests, a 40/40 scenario benchmark, and a README that states its limitations as clearly as its features — because trust is a feature.
>
> I'm interested in AI/LLM engineering, full-stack `[or security engineering]` roles and freelance work building custom assistants, automation, and evaluation systems. Let's talk: cyberspaceguardians@gmail.com · [Portfolio URL] · https://github.com/BHARGAV15008

### About section — short version (Featured/project blurb)
> Local-first AI assistant with tool-calling agents, real OS control, voice+face sessions, and a built-in LLM evaluation lab. Next.js · TypeScript · SQLite · Electron. 252 tools (91 core + 161 Cyber/AI-ML arsenal), 68 API routes, 138 tests. Tech: AI/LLM engineering, full-stack development, privacy-first design.

### Featured section order
1. Portfolio page — `[Portfolio URL]`
2. 2-minute demo video — `[Demo Video URL]`
3. Case study post (below) or PDF export of `case-study.md`
4. GitHub repo — `https://github.com/BHARGAV15008/AURA-A-Personal-Assistant`

### Experience / Project entry
**Independent Engineer / Founder — AURA** · `[Start Month Year] – [End Month Year or Present]` · `[City, Country or Remote]`
> Designed, built, and documented a local-first AI assistant end to end. See Featured for demo and case study.
(Then paste 3–4 of the strongest bullets from section 2.)

### Skills to add on LinkedIn
`Large Language Models (LLM)`, `AI Agents`, `Next.js`, `React`, `TypeScript`, `SQLite`, `Electron`, `Prompt Engineering`, `Model Evaluation`, `Application Security`, `Docker`, `Vitest`, `MediaPipe`, `Computer Vision`, `Voice User Interface`

---

## 5. LinkedIn post drafts

### Post 1 — Launch / showcase
> I built an AI assistant that lives on my machine — and can't act unless it knows it's me.
>
> AURA is a local-first personal assistant:
> 🧠 Streaming agent loop with 252 tools (91 core + 161 Cyber/AI-ML arsenal) across three permission tiers
> 🗣️ Real speech input/output (Whisper + local TTS) with honest browser fallbacks
> 🖐️ Camera gesture control + OS pointer automation over Sway IPC
> 🔐 Voice + face liveness verification before any sensitive action
> 📊 A built-in Model Lab that scores prompts/models on quality, latency, tokens and cost — with a hard budget cap
> 🧪 28 test files / 138 tests, 40/40 benchmark scenarios, zero lint errors
>
> Stack: Next.js 16, React 19, TypeScript, SQLite (node:sqlite), Electron, Docker.
>
> The hardest part wasn't the features — it was making the trust boundary real (server-issued sessions only, no client-asserted "unlocked" flags) and being honest about the limits (prototype voiceprint, installers pending, no offline ASR bundled yet).
>
> Case study + demo: [Portfolio URL]
> Code: https://github.com/BHARGAV15008/AURA-A-Personal-Assistant
>
> I'm open to AI/LLM engineering and full-stack roles — and to freelance builds for teams who want working assistant tools, not slide decks.
>
> #AI #LLM #NextJS #TypeScript #BuildInPublic #LocalFirst

### Post 2 — Technical deep-dive (great for credibility)
> A "password screen" is security theatre if the browser can just POST `{ unlocked: true }`.
>
> When I added voice + face unlock to my assistant AURA, I rewrote the trust model:
>
> 1. Enrollment accepts real audio/frames — features are extracted server-side.
> 2. Verification uses fresh single-use challenges: a spoken 3-word phrase (120s→60s TTL) or a random liveness action across 6–60 face frames (≥400 ms, geometry consistency, descriptor cosine ≥0.68).
> 3. Passing issues an opaque session in SQLite — 15-minute TTL.
> 4. Middleware checks `x-auth-session` on every execution endpoint; client-asserted headers are ignored and old session-creation endpoints return 403.
> 5. Regression tests replay the bypass attempts.
>
> Trade-off I'm explicit about: my voiceprint scorer is a prototype signal-processing model, not forensic identity.
>
> What's your favourite example of security theatre disguised as a feature?
>
> #AppSec #Biometrics #AI #SecurityEngineering #BuildInPublic

### Post 3 — Lesson learned / open to work
> 3 things building AURA taught me:
>
> 1. Evaluations are a product feature, not a script. Before comparing models, my eval lab checks worst-case cost first — runs stop as `budget_exceeded` with partial results instead of surprising my API bill.
> 2. Graceful degradation beats hard dependencies. OS control probes for Sway IPC → swaymsg → xdotool and tells the user what's available; TTS falls back from espeak to browser speech — never a fake audio file.
> 3. Writing limits into the README makes the whole project read as more credible. "Voiceprint is prototype, installers pending, offline ASR not bundled" built more trust in interviews than any superlative would.
>
> I'm currently exploring AI/LLM engineering + full-stack roles (and a few freelance builds). Portfolio: [Portfolio URL] · Demo: [Demo Video URL]
>
> #OpenToWork #AIEngineering #LLM #FullStack #NextJS

---

## 6. ATS & application tips

- **Filename:** `Bhargav Jani — AI Engineer.pdf` (not `resume_final_v3.pdf`).
- **One page** unless you have 5+ years' experience. Put Projects above Education if you're early-career/junior.
- **Mirror keywords from the job post** — e.g. if it says "RAG", "agentic workflows", "Next.js App Router", "evaluation", "TypeScript", make sure those exact terms appear in your bullets/skills.
- **Numbers win:** 252 tools (91 core + 161 Cyber/AI-ML arsenal), 68 API routes, 28 test files, 138 tests, 40/40 scenarios, 39 gestures, 10 modes, 14 views, 0 lint errors.
- **No unprotected PDFs or huge repos:** link the portfolio page and a 2-minute video; keep the repo link but don't attach the codebase.
- **GitHub README top:** put a short banner + 3 screenshots + one-line pitch + quickstart at the top (the README already has a strong feature table — just add screenshots).
- **Repo topics to add on GitHub:** `ai-agent`, `llm`, `nextjs`, `typescript`, `sqlite`, `local-first`, `electron`, `docker`, `voice-assistant`, `computer-vision`, `model-evaluation`, `biometrics`, `security`.

---

## 7. Interview cheat-sheet (30 seconds per question)

| Question | Answer skeleton |
|---|---|
| "What is AURA?" | Local-first personal AI assistant: streaming chat + tool loop, OS & gesture control, biometric gate, Model Lab evals. Solo-built, 68 routes, 252 tools (91 core + 161 Cyber/AI-ML arsenal), 138 tests. |
| "Hardest technical decision?" | Trust boundary: moved biometric verification server-side with fresh challenges + SQLite sessions; removed client-asserted auth; added bypass tests. |
| "How do you evaluate LLM quality?" | Model Lab: deterministic assertions per case, multi-provider runs, worst-case budget pre-check, timeouts, latency/token/cost metrics, regression compare. |
| "A failure you handled?" | OS control: designed 3 backends (Sway IPC → swaymsg → xdotool) with capability reporting; tested IPC framing against a real Unix socket server and fallbacks with fake binaries. |
| "Trade-offs / limitations?" | Prototype voiceprint, no offline ASR/TTS models bundled, Electron installers pending Electron binary, single-user scope. Documented in README. |
| "Why you?" | I own the whole loop — product spec, architecture, security model, tests, packaging, docs — and I'm honest about what's real. |
