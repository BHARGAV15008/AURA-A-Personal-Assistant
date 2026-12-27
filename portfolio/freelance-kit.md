# Freelance Kit

How to turn AURA into paid work — without overpromising. Rates below are **example starting ranges** in USD; adjust for your country, experience, and market. Your first 1–2 clients can be priced lower in exchange for testimonials and case studies.

---

## 1. What you can genuinely sell

You can deliver, right now, with this codebase as proof:

| Service | Why clients buy | Proof from AURA |
|---|---|---|
| **Custom AI assistant / chatbot with tools** | They want a bot that *does* things (query data, call APIs, retrieve docs), not just chat | Agent loop, tool tiers, confirmation flow, workflow engine, RAG, provider failover |
| **LLM evaluation & prompt quality audit** | Their AI feature is flaky or expensive and they can't tell if a change helps | Model Lab: deterministic cases, multi-provider runs, latency/token/cost, budget caps, regression compare |
| **Next.js AI feature / MVP build** | They need a working AI feature or prototype shipped fast | 68 API routes, SSE streaming, Next.js 16 + React 19 + SQLite |
| **Local-first / private deployment setup** | Privacy-sensitive teams want an AI tool that runs on their own machines | SQLite storage, BYO provider keys, Ollama support, Docker packaging |
| **Security hardening of an existing AI app** (only if you're comfortable) | They need auth boundaries, permission gates, redaction, audit trails | Server-issued sessions, middleware gate, ROE gating, tiered tools, redaction |
| **Automation & internal tools** | Repetitive manual workflows (scheduling, files, reports, notifications) | Workflow engine, custom tools, scheduler, notifications |

**Do not sell:** penetration tests or formal security certifications, guaranteed model accuracy, or anything requiring a licence/insurance you don't have. For security work, offer "security-focused code review & hardening" or deliver as a subcontractor to an established firm.

---

## 2. Profile setup

### Upwork / Contra title (≤ 70 chars for Upwork)
Pick one:
- `AI Assistant & LLM Agent Developer | Next.js + Evals`
- `AI Automation Developer | Custom Chatbots, Tools & LLM Evals`
- `Full-Stack AI Engineer | Next.js, Agents, RAG, Model Evals`

### Profile overview (long)
> I build AI tools that actually work — and prove it with measurements.
>
> Most AI pilots fail for two reasons: the demo can't do anything real, and nobody knows whether the model or prompt change made it better or just more expensive. I fix both.
>
> What I bring:
> • **Custom AI assistants** with tool calling (API calls, search, files, workflows), permission levels, confirmations, and clear failure handling
> • **LLM evaluation systems** — test suites, multi-provider comparisons, latency/token/cost tracking, budget caps, and regression reports so you can change prompts/models with confidence
> • **Full-stack delivery** — Next.js 16, React 19, TypeScript, SQLite, Docker; streaming UI, clean APIs, tests
> • **Security-minded architecture** — server-enforced sessions, tiered permissions, secret redaction, audit logs
>
> Recent proof: built **AURA**, a local-first AI assistant with a streaming tool-calling agent (91 core tools + a 161-tool Cyber/AI-ML arsenal), a built-in LLM eval lab, voice + gesture control, real OS automation, biometric session gating, and 140 passing tests. Case study and demo: [Portfolio URL].
>
> I work in clear, fixed-scope milestones — you always know what you're getting and when. Happy to start with a small paid discovery or pilot.
>
> Message me with what your AI feature does today and what "working" should look like.

### Short tagline (under 200 chars)
> AI automation & assistant developer. I build tool-calling chatbots, custom assistants, and evaluation systems so your AI works and you can measure it. Next.js · TypeScript · RAG · Evals.

### Profile picture + portfolio
- Clean headshot, neutral background.
- Portfolio item 1: AURA (use `case-study.md` + 3 mockups/screenshots + 2-min video).
- Portfolio item 2–3: Create two small demo builds from AURA capabilities (see “project catalog” below) so you don't only show one huge project.

---

## 3. Service packages (productised offers)

### Package A — "Assistant that does real things" ⭐ flagship
**For:** businesses with repetitive tasks across email/docs/APIs/internal tools that want an assistant with reliable actions.
- **Deliverables:** requirements call, tool/action design (3–5 actions), assistant backend + chat UI, confirmations for risky actions, logging, deployment (Docker or cloud), handover doc.
- **Timeline:** 2–3 weeks.
- **Starting range:** `$[1,500]–$[4,000]` (adjust locally; charge more for integrations).
- **Client provides:** API keys (their own), access to target APIs/systems, a point of contact.

### Package B — "Model & Prompt Quality Audit" (fast, easy to sell)
**For:** teams already shipping an AI feature who suspect a cheaper/more reliable model exists or had a regression after changing prompts.
- **Deliverables:** 20–30 test cases built with you, run across up to 3 model/provider targets, report with pass rate, latency, tokens, estimated cost, biggest failure patterns, recommended model + prompt changes, regression suite they can re-run.
- **Timeline:** 5–7 days.
- **Starting range:** `$[500]–$[1,800]` (fixed price; fastest first engagement).
- **Why it's great:** low commitment, measurable, naturally leads to Package A/C.

### Package C — "AI MVP / feature build (Next.js)"
**For:** founders/agencies needing a working AI feature (chat, RAG over docs, agent tool) in 2–4 weeks.
- **Deliverables:** scoped MVP in Next.js/TypeScript, streaming UI, SQLite/Postgres as appropriate, tests, deploy pipeline, README + handover.
- **Timeline:** 2–4 weeks.
- **Starting range:** `$[2,000]–$[6,000]`.
- **Note:** do not take fixed-scope MVPs without a clear written scope and weekly checkpoints.

### Add-ons
- Docker/self-hosted deployment setup: `$[300]–$[800]`
- Security hardening review (auth boundary, permissions, redaction): `$[600]–$[1,500]`
- Monthly maintenance / prompt + eval iteration retainer: `$[300]–$[1,200]/month`
- Paid discovery call (credited to project): `$[75]–$[150]`

**How to talk about price:** "For this scope I'd start around $X. If the scope changes after the discovery call, I'll re-quote before doing the work."

---

## 4. Project catalog listings (Upwork/Fiverr-style)

### Listing 1 — AI Assistant with Tool Calling
Title: `I will build an AI assistant that actually executes tasks`
> You'll get a custom AI assistant that does real work — looking up data, calling your APIs, running approved workflows — with human confirmation for risky steps and clear logs.
> Includes: action design, backend + chat UI, 3–5 tools/integrations, confirmations, deployment guide.
> Typical delivery: 7–14 days (basic / standard / premium tiers from `$[500]` / `$[1,500]` / `$[3,500]`).
> Message me first with your use case — if a simpler tool solves it, I'll tell you.

### Listing 2 — LLM Prompt/Model Evaluation
Title: `I will benchmark your LLM prompts across models for quality and cost`
> Not sure which model is worth it? I'll build a 20–30 case test suite from your real use cases, run it across up to 3 configured providers, and deliver a report with pass rate, latency, tokens, estimated cost, top failure patterns, and a recommendation — plus the test suite to re-run later.
> Great for teams that just changed a prompt and aren't sure it helped.
> Delivery: 5–7 days. From `$[500]`.

### Listing 3 — Next.js AI Feature / Chatbot MVP
Title: `I will build a Next.js AI chatbot or feature with TypeScript and SQLite`
> Production-shaped AI features: streaming chat, RAG over your docs, tool calling, clean Next.js APIs, tests, and deploy setup.
> Delivery: from `$[2,000]`.

**Tips:** add 3 portfolio images (the mockups in `portfolio/screenshots/` can be used for AURA — clearly labelled illustrative if not real captures), and a 2-line FAQ: "Do I own the code?" → "Yes, on final payment." "Do you use my API keys?" → "You provide keys; billing goes directly to your provider."

---

## 5. Proposal template

### Short proposal (Upwork / small jobs)
> Hi `[Name]` — I read your post about `[their specific problem]`.
>
> I've built exactly this shape of system: AURA, a local-first AI assistant with tool calling, confirmations for sensitive actions, and an evaluation lab for comparing models on quality and cost. You can see the case study here: `[Portfolio URL]`.
>
> For your project, I'd start by `[first concrete step]`, then `[second step]`. You'll get `[specific deliverable]` in `[X days]`.
>
> One question so I can be precise: `[smart clarifying question — e.g. which API must the assistant call?]`
>
> Happy to jump on a 15-minute call. — `Bhargav Jani`

### Detailed proposal (larger projects)
> **Subject:** `[Project]` — approach, milestones, timeline
>
> Hi `[Name]`,
> **What I understood:** `[2–3 sentences restating their goal, constraints, success criteria — show you read it]`.
> **How I'd approach it:**
> 1. `[Discovery: X days — clarify data sources, tools, edge cases]`
> 2. `[Build: Y days — deliverable A, B]`
> 3. `[Test & handover: Z days — eval suite, docs, deployment]`
>
> **Relevant proof:** AURA (`[Portfolio URL]`, `[Demo Video URL]`) — a local-first assistant with a streaming tool-calling agent, 252 permissioned tool descriptors (91 core + 161 Cyber/AI-ML arsenal), a budget-capped LLM evaluation lab, a server-enforced biometric gate, and 140 automated tests.
>
> **Milestones (fixed scope):**
> - M1 — `[e.g., action design + test suite]` — `$[X]`
> - M2 — `[e.g., working assistant + UI]` — `$[Y]`
> - M3 — `[e.g., evals, docs, deployment]` — `$[Z]`
>
> **What I need from you:** `[API access/keys, sample data, a 30-min weekly check-in]`.
> **Not included:** `[hosting fees, third-party API costs, out-of-scope integrations]`.
>
> I estimate `[N weeks]`. Shall we start with a 15-minute call on `[2 time options]`?
> `Bhargav Jani` · `[Portfolio URL]`

---

## 6. Discovery call questions

Ask these before quoting:
1. What does your workflow look like today, step by step? Where does it break?
2. What does "working" look like in numbers — time saved, errors reduced, cost per query?
3. What systems/tools should the assistant call? Who owns API access?
4. Who are the users? How many? What permissions differ between them?
5. What data is sensitive? Where must it live?
6. Which model/provider do you use today, and what's the budget per month?
7. What have you tried that didn't work?
8. What's the deadline and who signs off?
9. What budget range have you set for this? (Ask — then stay quiet.)
10. Why me / why this approach vs. an off-the-shelf tool?

---

## 7. Scope / SOW mini-template

```
Client: [Name]
Project: [one-line outcome]
Out of scope: [explicit list]
Deliverables:
  1. [artifact + acceptance check]
  2. [...]
Milestones & payment:
  - M1: [deliverable] — [date] — [X]% payment
  - M2: ...
  - M3: [handover: code, docs, 30-min walkthrough] — [date] — [X]% payment
Client responsibilities: [access, feedback within 2 business days, API keys]
Assumptions: [provider fees excluded, revisions included: 2 rounds]
Change process: written change request → estimate → approval before work
Ownership: code transfers on final payment; I may reuse generic skills/knowledge
Confidentiality & data handling: [per their NDA; never store their keys]
```

---

## 8. Red flags & boundaries

- **"Just test this site without permission / hack this account."** → Decline. Only work under written authorization with a defined scope (Rules of Engagement). You can build them an ROE-gated internal tool instead.
- **"Make it guaranteed 100% accurate / never hallucinate."** → Explain evals + guardrails + fallbacks; set measurable targets instead.
- **"Fixed budget, unclear scope, start today."** → Offer a paid discovery or Package B audit first.
- **Unrealistic deadlines on low budget** → quote the real timeline or reduce scope.
- **Requests to share your AURA keys or client keys in chat** → never. Use their own API accounts or a secret manager.
- **No written scope, no deposit** → 30–50% upfront or milestone billing for new clients.

---

## 9. First 30 days of freelancing

**Week 1**
- Set up profiles (Upwork + one other: Contra, Fiverr, Toptal if eligible, or a "Hire Me" section on your portfolio).
- Publish 2–3 project-catalog listings (from section 4).
- Polish AURA portfolio item (copy from `case-study.md`; add 3 mockups/screenshots + demo link).
- Write a one-page "Work with me" menu (Packages A/B/C).

**Week 2**
- Send 15–20 tailored applications on Upwork (only jobs matching your packages; skip spray).
- Send 10 direct outreach emails/messages to small agencies (web dev agencies often need an AI engineer subcontractor) and local businesses with manual workflows.
- Post a short LinkedIn post offering the free/cheap "Model up Prompt Quality Audit" for the first 2 businesses.

**Week 3**
- Follow up once on every unanswered message.
- Offer a free 20-minute "AI automation opportunity" call.
- Publish one technical post/project catalog sample ("How I'd evaluate your chatbot in 5 days").

**Week 4**
- Review responses; adjust titles/keywords/proposals.
- Ask every rejected or interested lead one question: "What would have made this a yes?"
- Aim for first paid audit/MVP. Ask for a testimonial immediately after delivery.

---

## 10. Testimonial ask (after delivery)

> "Thanks `[Name]` — really enjoyed building `[X]`. Could you write 2–3 sentences I can quote on my site about the problem, what we delivered, and the result (numbers if possible)? Totally fine if you'd rather keep it anonymous — I can phrase it as 'Founder, B2B SaaS'."

---

## 11. Portfolio item blurb for marketplaces

**Short:**
> Built AURA — a local-first AI assistant with a streaming tool-calling agent (252 permissioned tool descriptors: 91 core + 161 Cyber/AI-ML arsenal), a built-in LLM evaluation lab (multi-provider, budget-capped, regression compare), server-issued voice + face session gate, OS/gesture control, and 140 automated tests. Stack: Next.js 16, React 19, TypeScript, SQLite, Electron, Docker.

**Long:**
Use `case-study.md`, trimming "Security career track" context and keeping: problem → what I built → hard problems → results → limitations (limitations build trust here).
