# Demo Script & Outreach Templates

Includes demo scripts, recording tips, and copy-paste outreach messages for jobs, freelance clients, and startup design partners. Replace every `[...]` placeholder.

---

## 1. Demo scripts

### 30-second pitch (recruiters, networking, intro)
> "I built AURA, a personal AI assistant that runs entirely on your machine. It chats with streaming responses and can actually control the computer — open things, move the pointer, run safe workflows — through 252 tools (91 core + 161 Cyber/AI-ML arsenal) with permission tiers and confirmation. Before anything risky runs, it verifies it's me with voice or face liveness and issues a short-lived server-side session. It also has a Model Lab so I can compare models on quality, speed and cost with a hard budget cap. It's a Next.js/TypeScript/SQLite app with 138 passing tests, and it's my main portfolio project. Want to see a 2-minute demo?"

### 2-minute screen recording script (the one you should record)

**Setup:** run `npm run dev`, dark theme, window at 1440×900, browser zoom 100%, a clean demo database or blurred personal data, microphone muted unless showing voice. Close notifications.

| Time | Screen | Action | Voiceover / captions |
|---|---|---|---|
| 0:00–0:10 | Home | Hover orb, show sidebar | "This is AURA, a local-first AI assistant I built with Next.js, TypeScript and SQLite. Everything stays on this machine." |
| 0:10–0:35 | Chat | Ask "Calculate 15 * 4 + 2 and tell me the time" | "It streams replies and calls tools. Watch — it runs the calculator and returns 62. Tools have permission tiers: read-only tools run directly, but side-effecting actions require confirmation." |
| 0:35–0:50 | Chat / Tools | Gesture at a Tier 1 tool or confirmation prompt | "Chat stays open, but Tier 1 and Tier 2 tools need a verified session — otherwise the gateway returns a verification requirement." |
| 0:50–1:15 | Voice & Vault | Show evaluation/unlock state; briefly show face liveness or voice challenge if camera available (otherwise screen only) | "Unlock is server-side. Voice uses a spoken 3-word challenge; face requires a random liveness action across multiple frames, then the server issues a 15-minute session stored in SQLite. The browser can't fake an unlocked flag." |
| 1:15–1:35 | Visualisation | Show 3D graph, maybe fullscreen | "This is the live system graph — only actively running processes become nodes, with activity links and filters. If the camera is on, hand gestures move the real cursor, and a double-clap toggles this process panel." |
| 1:35–1:55 | Model Lab | Show a completed suite run, compare chart | "Because models change every week, I built Model Lab into it: deterministic eval cases run across providers, measuring pass rate, latency, tokens and estimated cost with a hard budget cap and regression compare." |
| 1:55–2:00 | Outro card / portfolio URL | — | "Built solo — 252 tools (91 core + 161 Cyber/AI-ML arsenal), 68 API routes, 28 test files, 138 tests, 40 out of 40 benchmark scenarios. Case study and repo at [Portfolio URL]." |

**Tip:** if the audio is bad, skip voiceover and use on-screen text captions (CapCut/DaVinci/Shotcut). Keep the recording under 2:15. Re-record instead of leaving long loading spinners.

### 5-minute technical walkthrough (interviews / client calls)

1. **Product context (0:00–0:30):** problem, user, why local-first.
2. **Demo (0:30–2:00):** chat + tool call + permission tier; graph; one biometric gate moment.
3. **Architecture (2:00–3:15):** show a diagram (`01_system_architecture.png` or your portfolio page) — route handlers, agent loop, tool tiers, middleware gate, SQLite, provider resolution/failover.
4. **Model Lab deep-dive (3:15–4:15):** open a suite, show a run and compare; explain worst-case budget check, timeouts, redaction, export.
5. **Engineering rigour (4:15–4:45):** tests (138), benchmark 40/40, lint/typecheck, Electron/Docker packaging, limitations (deterministic swarm engine, Python 3 needed for arsenal, prototype voiceprint, 501 streaming ASR, installers not generated).
6. **Trade-offs & next (4:45–5:00):** prototype voiceprint, offline Whisper/Piper next, installer signing, component tests.

---

## 2. Recording checklist

- [ ] `npm run dev`; open `http://localhost:3000`; make sure data has a few memories/tools/runs so screens don't look empty.
- [ ] Hide real secrets and personal info: blur/blur via CSS devtools or use a demo DB; never show `.env.local`.
- [ ] Turn off notifications (Do Not Disturb), close extra tabs, hide OS top bar if possible.
- [ ] 1440×900 (or 1920×1080) recording, 30 fps, MP4; clean microphone or captions.
- [ ] Export under 20 MB if uploading to LinkedIn directly; otherwise unlisted YouTube/Loom.
- [ ] Put the URL in `[Demo Video URL]` in `portfolio/index.html`.
- [ ] Capture 9 screenshots for `portfolio/screenshots/` per `portfolio/screenshots/README.md` (replace the mockups).

---

## 3. Outreach templates

### A. Recruiter / cold LinkedIn note (≤ 300 chars)
> Hi `[Name]` — I'm applying for `[role]` at `[company]`. I built AURA, a local-first AI assistant (streaming agent loop, 91 core + 161 arsenal tools, LLM eval lab, biometric session gate, 138 tests). Quick demo: `[Portfolio URL]`. Would you be open to reviewing my application? Thanks!

### B. No connection / follow-up note (≤ 300 chars)
> Hi `[Name]` — following up on my application for `[role]` at `[company]`. My portfolio has a 2-min demo of AURA, a local-first AI assistant I built end to end with Next.js/TypeScript/SQLite. `[Portfolio URL]` — happy to send more if useful. Thanks for your time!

### C. Hiring-manager email (role-specific)
**Subject:** `[Role]` at `[Company]` — AI engineer who built a local-first assistant with evals + auth

> Hi `[Name]`,
>
> I'm applying for the `[Role]` role at `[Company]`. I build LLM agents with a bias toward measurable reliability.
>
> I recently built AURA end to end: a local-first personal AI assistant with a streaming tool-calling agent, 252 permissioned tool descriptors (91 core + 161 Cyber/AI-ML arsenal), multi-provider failover, and a built-in **Model Lab** for deterministic evals with latency/token/cost tracking and hard budget caps. It also includes a server-issued biometric gate (voice + face liveness) protecting side-effecting actions, and real OS/gesture control with graceful fallbacks.
>
> Why it might fit `[Company]`: `[one specific line tying your work to their product/stack — e.g. "you're building agents that need safe tool execution and evaluation, which is exactly what I focused on"]`.
>
> Stack: Next.js/React/TypeScript, SQLite, Electron, Docker. 28 test files / 138 tests, 40/40 benchmark scenarios, clean build.
>
> 2-minute demo: `[Demo Video URL]` · Case study: `[Portfolio URL]` · Code: `https://github.com/BHARGAV15008/AURA-A-Personal-Assistant`
>
> I'd love 15 minutes to learn more. Resume attached.
> `Bhargav Jani` · `cyberspaceguardians@gmail.com` · `+91 94297 64046` · `[LinkedIn URL]`

### D. Referral request (to a former colleague/friend)
> Hi `[Name]` — hope you're doing well. I'm applying for `[Role]` at `[Company]`. If you feel comfortable, would you be willing to refer me or point me to the right recruiter? AURA (my local-first AI assistant project) is my main proof: `[Portfolio URL]`. No pressure at all — and happy to answer anything. Thanks!

### E. Post-rejection follow-up (valuable, almost nobody does it)
> Hi `[Name]` — thanks for considering my application for `[Role]`. I'd really value a quick pointer if you have a minute: was there a skill or experience gap that made the difference? I'm focused on `[AI engineering / full-stack]` and want to close it. Thanks either way — I'll keep following `[Company]`.

### F. Freelance cold email (small agency / business)
**Subject:** Idea for `[their business]:` custom assistant for `[specific manual task]`

> Hi `[Name]`,
>
> I noticed `[specific observation about their business/workflow — newsletter, site, job post]`. `[Specific task]` seems like something an assistant could handle with a handful of approvals.
>
> I've built an AI assistant platform with tool calling, confirmations, and built-in evaluations so quality/cost can be measured before rolling out (demo: `[Portfolio URL]`). I help teams build two things:
> 1. A custom assistant that executes your workflow with human confirmation
> 2. A 5-day prompt/model quality audit to reduce cost and flakiness in an existing AI feature
>
> If it's useful, I can send a 1-page outline for `[their context]`. Would you be open to a 15-min call this week?
> `Bhargav Jani` · `[Portfolio URL]` · `cyberspaceguardians@gmail.com`

### G. Upwork proposal opener (first two lines matter most)
> Your post says you need `[exact outcome]`. I've built the same shape in AURA — a tool-calling assistant with approvals, evals, and deployment ([Portfolio URL]). For your case I'd start with `[first step]` and deliver `[deliverable]` in `[X]` days.

(Then continue with the short proposal template from `freelance-kit.md`.)

### H. Startup design-partner invitation
> Hi `[Name]`, I'm building AURA, a local-first AI assistant that controls your desktop safely — permissioned tool tiers, voice/face verification before sensitive actions, and a built-in model evaluation lab. It runs on your machine (SQLite) and uses your own provider keys. I'm looking for 3–5 design partners who use assistants or automation daily to run real workflows and tell me what's missing. Free during the pilot, and I'll do setup with you. 2-min demo: `[Demo Video URL]`. Interested?

### I. LinkedIn post to attract clients (freelance)
> Most "AI chatbot" projects end at a demo. The ones that survive production have two unglamorous things:
>
> 1. Tools with permissions and confirmations — so the bot can't do something irreversible without a human "yes".
> 2. Evaluations — so you know whether the new prompt/model is better or just different.
>
> I built both into my local-first assistant project (AURA): 252 tiered tool descriptors (91 core + 161 Cyber/AI-ML arsenal), a biometric session gate, and a Model Lab that runs deterministic evals across providers with a budget cap.
>
> If your team is stuck at demo-stage AI, I take on two kinds of fixed-scope projects:
> • 5 days — "Model & Prompt Quality Audit" (20–30 test cases across up to 3 providers → report + recommendation)
> • 2–3 weeks — "Assistant that does real things" (custom tool-calling assistant with confirmations + deployment)
>
> Details: `[Portfolio URL]`. DM me with what your workflow looks like today.

### J. Follow-up (3–5 business days later)
> Hi `[Name]` — just bumping this in case it got buried. One quick idea for `[their context]`: `[one specific, useful suggestion]`. If now isn't the right time, no worries — I'm around when it is. `[Portfolio URL]`

---

## 4. Application tracker (make a simple sheet)

| Column | Why |
|---|---|
| Company / client | — |
| Role / project | — |
| Source link | Job board, referral, cold outreach |
| Date applied | — |
| Contact + role | Name/email/LinkedIn |
| Variant used | AI / Full-stack / Security / Founder / Freelance package |
| Status | Applied → Viewed → Screen → Interview → Offer / Rejected |
| Follow-up date | 5 business days later |
| Next step | e.g. "send case study PDF", "prepare system design answer" |
| Notes | Interviewer names, questions asked, learnings |

**Weekly rhythm (job search):**
- 15–20 tailored applications per week (quality > spray).
- 5 warm outreach messages (referrals, recruiters, hiring managers).
- 2 mock interviews or 1 project deep-dive rep.
- 1 technical blog/LinkedIn post (shows continued work; repurpose from `resume-and-linkedin.md`).
- Track and review weekly: which variant/role/source gets responses.

**Weekly rhythm (freelance):**
- 10 tailored proposals + 10 direct outreach messages.
- 2 discovery calls.
- 1 follow-up pass on all pending threads.
- 1 case study/testimonial ask after each delivery.

---

## 5. Turning this into repeatable income

Once you land your first job or client, capture the proof immediately:
- Screenshot/quote the outcome ("cut eval time from 2 days to 3 hours", "shipped MVP in 18 days").
- Add a line to `case-study.md` or a new portfolio entry.
- Update `portfolio/index.html` and LinkedIn Featured.
- Ask for a recommendation (LinkedIn) or testimonial (email).

Each completed engagement makes the next one easier. Good luck — you already did the hardest part: you shipped a real system.
