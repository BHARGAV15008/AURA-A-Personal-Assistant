# Startup Kit — AURA

Honest, early-stage positioning and launch materials. AURA is a working personal build today — **not** a funded product with users or revenue. This kit helps you test the startup path cheaply: talk to potential users, run a pilot, validate willingness to pay *before* incorporating or building billing.

Playbooks below are general guidance, not legal, tax, or investment advice — consult a professional before incorporating or raising money.

---

## 1. Positioning

### One-liner (10 words)
**AURA — your AI assistant that runs entirely on your machine.**

### Elevator pitch (30 seconds)
> Cloud assistants are great until you want them to touch your computer, your files, or your voice data. AURA is a local-first personal assistant that chats, speaks, sees gestures, controls your desktop safely, and locks dangerous actions behind voice + face verification. It also has a built-in eval lab so you can measure which model or prompt actually works for you — with a hard budget cap. Everything stays on your machine in SQLite. No signup, no cloud storage.

### The 2-minute narrative
> "Siri and ChatGPT can't safely act on my computer, and local scripts can't be trusted with my credentials. I wanted an assistant that lives where I live — on my machine — can actually move my cursor, launch apps, manage files and workflows, and knows it's really me before doing anything risky.
>
> So I built AURA. It's a desktop-capable Next.js app: streaming chat with 252 tiered tool descriptors (91 core + 161 Cyber/AI-ML arsenal), real voice input/output, camera gesture control, a 3D view of running processes, and a biometric gate — voiceprint and multi-frame face liveness — that issues short-lived sessions enforced server-side, not in the browser.
>
> And because LLM quality shifts every few weeks, I built Model Lab into it: eval suites scored across providers with latency, token cost, budget caps, and regression comparison. That means I can measure before I trust a model switch.
>
> Today it's a personal build that I use and test daily. I'm looking for a handful of design partners — developers, security engineers, privacy-conscious power users — to run real workflows on it and tell me what to build next."

### Problem → Solution

| Problem | Who feels it | How AURA addresses it |
|---|---|---|
| Cloud assistants require sending conversations, screen context, voice, and files to third parties | Privacy-conscious professionals, security engineers, researchers | Local-first: SQLite on device, provider keys only server-side, no signup or hosted storage |
| Assistants can't actually act on the OS safely | Power users, developers, sysadmins | Real OS/pointer control with capability probing, permission tiers, human confirmation, and fail-closed ROE gating |
| No identity boundary before sensitive actions | Anyone automating their machine | Voice + face liveness verification issuing short-lived server-side sessions |
| The right model/prompt changes weekly; guesses are expensive | AI-heavy users, small teams | Model Lab: deterministic evals, multi-provider runs, budget caps, token/latency/cost tracking, regression compare |
| Voice UX often fakes audio/transcripts | Power users | Real TTS (local espeak / optional Orpheus) + real STT (Whisper); explicit fallbacks, never fabricated audio |

### Why now (2026)
- Open-weight and provider models are strong enough for local-first tool agents, and multi-provider access is cheap/commoditised.
- Privacy regulation and enterprise skepticism push interest toward local-first / "bring your own key" tools.
- Desktop LLM PCs and local inference are becoming mainstream, making "local assistant that controls your machine" timely.
- Evaluation tooling is still immature; teams are asking "which model is best for *our* workload and at what cost?"

### Differentiation (honest)
- **vs. cloud assistants (ChatGPT/Claude/Gemini desktop):** privacy and control; works with multiple providers and local Ollama; real permissioned OS actions; you own the data and the eval loop.
- **vs. code editors with AI (Cursor/Copilot):** AURA is not a coding IDE — it's a personal system assistant across voice, gestures, workflows, memory, and security workbench.
- **vs. raw Ollama/OpenWebUI:** AURA adds a permissioned tool loop, biometric gate, OS control, biometrics, gestures, and Model Lab.
- **Wedge:** "The local-first assistant with a real security boundary and built-in model evals."

### Honest checks before launch
- Name/trademark search for "AURA" in your jurisdiction and product class (crowded name — be prepared to rename; check domains + social handles).
- Confirm licenses of all bundled assets (MediaPipe model cards, fonts/icons, dependency licences). You currently use `@mediapipe/tasks-vision` with vendored models — review Apache 2.0 / model card obligations.
- Pick a licence for your own code (e.g. MIT, Apache-2.0, or source-available/BSL if you want commercial protection). Open source builds community; source-available protects monetisation. Choose consciously.

---

## 2. Target customers (pick 2 to start)

1. **Privacy-conscious developers / sysadmins** — want a local assistant that controls their Linux desktop, evals models, automates workflows. High pain, high technical bar, good pilots.
2. **Security engineers / penetration testers (authorized testing only)** — value ROE-gated security workbench, audit chain, offline crypto lab. Never market as tooling for unauthorized access.
3. **Small consultancies/teams** wanting an internal local assistant with BYO API keys.
4. **Accessibility / hands-free power users** — gesture/clap control; need care, testing, and sensitivity to what "accessible" really requires.

Where to find early users: Linux/self-hosting communities, local AI meetups, privacy/foss forums, security Discords (follow rules), developer newsletters, niche subreddits, local startup ecosystem. **Talk to 10 real people before writing pricing.**

---

## 3. Business model options (pick when validated)

| Model | How it works | Pros | Risks |
|---|---|---|---|
| **Open-core / paid desktop** | Free source-available core; paid packaged installers + auto-updates + support | Simple, privacy-friendly | Support burden; open-core feature split tricky |
| **Bring-your-own-key Pro licence** | One-time or annual licence for unsigned→signed installer, Model Lab + management features | No hosted cost; works offline | Piracy; requires installer polish |
| **Paid customization / integration services** | Build custom assistants/automations on AURA for clients | Fastest revenue early | Not scalable; you're essentially freelancing (see freelance kit) |
| **Team/hosted control plane (later)** | Local agents report to optional team console; org policies/scopes | Recurring revenue | Breaks local-first promise if not optional; security/cert burden |
| **Eval platform spin-out (later)** | Hosted Model Lab for teams with shared suites/runs (only if truly valuable) | Hot market | Multi-tenant compliance, cloud cost, crowded space |

**Recommendation:** start with paid customization/pilot contracts + a free local build; only add billing after 5+ people ask to pay. No payments code exists in AURA today and none is needed for a pilot.

---

## 4. Validation plan (next 30 days)

**Week 1 — Package**
- Finish placeholders in `portfolio/index.html`; host at `[Portfolio URL]`.
- Record the 2-min demo.
- Create a simple "Register interest / Book a pilot" mailto: `cyberspaceguardians@gmail.com`.

**Week 2 — Interviews**
- Talk to **10** people in your two chosen segments (15–20 min each).
- Script: "Show me how you use assistants today." → "What's annoying or unsafe?" → show 2-min demo → "Would you use this next week? What would block you?" → "What would you pay for?" (No pitching until after problems.)

**Week 3 — Pilot**
- Choose 3–5 design partners. Give them a private build (Docker or standalone instructions).
- Agree success criteria up front, e.g.: "within 2 weeks, run 3 workflows that save you 30+ min/week" or "use Model Lab to pick a model for one real task and report cost/quality".
- Collect one paragraph of feedback you can use (with permission).

**Week 4 — Decide**
- If ≥ 3 pilots have a clear repeated use case and ≥ 1 offers money or a signed pilot letter → continue to paid pilot/open-core launch.
- If not → keep AURA as a flagship portfolio project and use it for jobs/freelance. That's still a win.

---

## 5. Pricing hypotheses (for conversations, not a price list)

- **Paid pilot:** fixed 2–4 week scope, e.g. `$[XXX]` — customize an assistant workflow for one user/team, measure time saved.
- **Custom integration:** `$[XX]–$[XXX]/hour` or fixed-scope from `$[XXX]`.
- **Desktop licence (if packaged):** one-time `$[XX]` or `$[XX]/year` including updates + Model Lab. Use competitor pricing (desktop AI tools, utilities) as anchors; don't guess too low.
- **Never:** claim enterprise certification/compliance readiness you don't have.

---

## 6. Pitch deck outline (10 slides)

1. **Title** — AURA: your AI assistant that runs on your machine. `Bhargav Jani`, `cyberspaceguardians@gmail.com`, `[Portfolio URL]`, date.
2. **Problem** — Today's assistants are remote, can't safely act on your desktop, and quality/price change weekly. Show the gap in 3 bullets.
3. **Solution / demo** — What AURA does in one sentence + 2–3 mockups/screenshots + 15–30 s demo clip.
4. **Why now** — Local models + provider abundance + privacy skepticism; you can own your assistant and your keys.
5. **Product** — Feature pillars: Agent + 252 tool descriptors (91 core + 161 Cyber/AI-ML arsenal) + 50-agent swarm, Voice/gestures, Biometric gate, Model Lab, Local-first storage.
6. **Architecture / trust** — One simple diagram (server-issued sessions, tiers, ROE, local SQLite, BYO providers). Emphasise real OS control and safety.
7. **Traction / evidence** — What exists: working build, 138 tests, 40/40 benchmark, pilot results, demo views. Be honest: "solo build; X pilot users; no revenue yet."
8. **Business model** — Paid pilots + open-core desktop + optional team features (pick 1–2).
9. **Go-to-market** — Where the first 100 users come from (communities, content, demos, security/AI channels).
10. **Ask / next** — What you need: 3–5 design partners / advisor / pre-seed `$[X]` for `[18 months runway]` / hiring a designer/engineer. Use a concrete milestone list.

---

## 7. Landing page copy (paste into a simple one-pager)

**Hero**
> **Your AI assistant that actually runs on your machine.**
> Chat, voice, gestures, real desktop control — with a biometric lock and built-in model evaluations. Private by default.
> `[Join the pilot — email us]` · `[Watch 2-min demo]`

**Three benefit blocks**
1. **Lives locally, not in someone's cloud.** SQLite on your machine. Provider keys stay server-side. No signup, no hosted archive of your life.
2. **Does real work — safely.** 252 tiered tool descriptors (91 core + 161 Cyber/AI-ML arsenal), confirmations for risky actions, ROE-gated security workbench, and voice + face liveness before anything sensitive.
3. **Knows which model is worth it.** Model Lab scores real tasks across providers with latency, tokens, cost, hard budget caps, and regression compare.

**Proof strip**
> 252 tools (91 core + 161 Cyber/AI-ML arsenal) · 68 API routes · 39 gestures · 28 test files / 138 tests · 40/40 benchmark scenarios · Linux / macOS / Windows packaging config

**FAQ**
- *Is my data sent to the cloud?* Only to the model provider you configure. Storage and most processing are local.
- *Do I need a GPU?* No — bring API keys and/or use local Ollama. Voice TTS can use local `espeak`.
- *Does it work on Linux?* Yes — built and heavily tested on Linux; Electron/Docker packaging included (installers still being finalised).
- *Is it a finished commercial product?* Not yet — it's a working personal build opening a small paid pilot phase.
- *Can it run any command without asking?* No. Tiered permissions, confirmations, and biometric sessions gate execution.

---

## 8. Founder ops checklist (do when pilot validates)

- [ ] Decide licence + add `LICENSE` file (open-source vs source-available).
- [ ] Check name/trademark/domain availability; pick product name.
- [ ] Write `/privacy` and `/terms` pages in plain language (what data, where stored, third parties).
- [ ] Add a security disclosure contact + `SECURITY.md` policy in the repo.
- [ ] Simple invoicing tool + business bank account (depending on country).
- [ ] Register entity (sole proprietorship/LLC/Pvt Ltd depending on country) once revenue is real.
- [ ] Keep an "evidence folder": pilot feedback, screenshots, benchmark outputs, testimonials with permission.
- [ ] Do not scrape/contact people on forums where DMs are prohibited; follow community rules.

---

## 9. Pitch soundbites

- "Local-first is not a feature; it's the trust model."
- "AURA doesn't just talk about running commands — it moves the cursor, with a permission tier and a verified session."
- "We measured before we trusted: deterministic evals, budget caps, regression gates."
- "If the browser says 'unlocked', we ignore it. The server issues the session."
