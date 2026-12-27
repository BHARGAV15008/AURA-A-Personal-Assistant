# AURA — Career & Startup Kit

Everything you need to turn this project into job applications, freelance leads, and a startup narrative. It's written in plain, honest, results-oriented language — no inflated claims, because interviewers and clients will probe anything that smells fake.

**Fill in one command (then review price/date/client placeholders manually):**

```bash
node scripts/fill-portfolio.mjs \
  --name "Your Name" --email "you@example.com" --phone "+91 ..." \
  --location "City, Country" --github "https://github.com/you" \
  --linkedin "https://linkedin.com/in/you" --portfolio "https://you.dev" \
  --demo "https://youtu.be/..." --repo "https://github.com/you/aura"
```

The script backs up the originals to `portfolio/.fill-backup-<timestamp>/` before editing.

**Placeholders used across the kit** (already filled: `Bhargav Jani`, `cyberspaceguardians@gmail.com`, `+91 94297 64046`, `https://github.com/BHARGAV15008`, repo `https://github.com/BHARGAV15008/AURA-A-Personal-Assistant`):

| Placeholder | Replace with |
|---|---|
| `[Your Name]` | your full name |
| `[email]` | professional email |
| `[phone]` | phone with country code |
| `[City, Country]` | your location (or "Remote — [Country]") |
| `[GitHub URL]` | `https://github.com/<you>` |
| `[LinkedIn URL]` | `https://linkedin.com/in/<you>` |
| `[Portfolio URL]` | where you host `portfolio/index.html` |
| `[Demo Video URL]` | Loom/YouTube unlisted link to the 2-min demo |
| `[Repo URL]` | optional override for the repo link (already filled with `https://github.com/BHARGAV15008/AURA-A-Personal-Assistant`) |

---

## What's in this folder

| File | Use it for |
|---|---|
| [`case-study.md`](case-study.md) | The deep project write-up for your portfolio, GitHub, and interviews |
| [`resume-and-linkedin.md`](resume-and-linkedin.md) | Resume summary + bullets, skills, LinkedIn headline/About, launch posts |
| [`security-track.md`](security-track.md) | Security / pentest / network & system security / sysadmin role variants, cert & lab roadmap |
| [`startup-kit.md`](startup-kit.md) | Positioning, one-liner, pitch deck outline, landing copy, pricing options, founder checklist |
| [`freelance-kit.md`](freelance-kit.md) | Upwork/LinkedIn profile copy, service packages, proposals, discovery questions |
| [`demo-and-outreach.md`](demo-and-outreach.md) | Demo scripts (30s / 2min / 5min) + recruiter/client outreach templates |
| [`index.html`](index.html) | A ready-to-host single-file portfolio page (open it in a browser) — name, email, phone, GitHub already filled |
| [`screenshots/`](screenshots/) | 9 illustrative UI mockups wired into the page — swap in real captures with the same filenames |

---

## Screenshot checklist

Nine **illustrative UI mockups** are already generated for `portfolio/screenshots/` (built as SVG → PNG via `scripts/generate-portfolio-mockups.py` using the available `rsvg-convert`; the OpenCode image-model balance was empty, so these are deterministic renderings instead of AI images). They are labelled "ILLUSTRATIVE UI MOCKUP" on each image and on the page. Replace them with real captures using the same filenames whenever you're ready — nothing else needs to change. Capture at 1440×900 or 1600×1000, dark theme, real data, no secrets visible (blur API keys/emails).

| File | View | What to show |
|---|---|---|
| `01-home.png` | Home / Dashboard | The AURA orb or humanoid, quick actions, system graph summary |
| `02-chat.png` | Chat | A real conversation with a tool call/result and markdown formatting |
| `03-visualisation.png` | Visualisation | 3D system graph with running-process nodes and activity links |
| `04-model-lab.png` | Model Lab | A suite with cases, run results (pass rate/latency/cost), compare view |
| `05-gesture.png` | Gesture Control | Gesture grid with symbols + embedded System Control panel |
| `06-voice-vault.png` | Voice & Vault | Voice/face enrollment or unlock challenge state (no raw biometric data) |
| `07-security.png` | Security | ROE scopes, REAL/SIMULATED badges, offline crypto lab |
| `08-memory.png` | Memory | Saved/global memories and knowledge base entries |
| `09-tools.png` | Tools | Tool catalogue with tiers and search |

Optional: a 30–60s screen recording (camera + hand gesture moving the cursor, plus a clap toggling the process panel) is worth more than any single image. Check the Linux/X11/Wayland notes in the main `README.md` before recording gesture control.

See [`screenshots/README.md`](screenshots/README.md) for exact routes and capture tips.

---

## 7-day launch plan

**Day 1 — Package**
- Fill placeholders in `case-study.md`, `resume-and-linkedin.md`, `startup-kit.md`, `freelance-kit.md`, `index.html`.
- Capture screenshots into `portfolio/screenshots/`.
- Publish `portfolio/index.html` (GitHub Pages, Netlify Drop, Cloudflare Pages — all free). Point `[Portfolio URL]` at it.

**Day 2 — Code home**
- Put the project on GitHub (public if comfortable; otherwise a private repo + a redacted public README). Add topics: `nextjs`, `react`, `typescript`, `ai-agents`, `llm`, `local-first`, `sqlite`, `electron`, `voice-assistant`, `model-evaluation`.
- Make sure `.env.local`, `data/`, and `node_modules/` are not committed (`.gitignore` already covers them). Run `git status` before pushing.
- Add 3–5 screenshots to the README top.

**Day 3 — Resume + LinkedIn**
- Paste the tailored bullets from `resume-and-linkedin.md` into your resume (choose ONE target role variant per application).
- Update LinkedIn headline, About, Featured (link portfolio page + demo video + repo), and add AURA under Projects/Experience.

**Day 4 — Demo**
- Record a 2-minute demo following `demo-and-outreach.md`. Host it unlisted; keep it crisp.
- Publish a launch post on LinkedIn (draft included).

**Day 5 — Job applications**
- Apply to 10–15 roles: AI/LLM Engineer, AI Application Engineer, Full-Stack Engineer (Next.js), Founding Engineer at early startups. Use the recruiter/hiring-manager templates.
- Always attach the case study PDF or link, not the 44 MB repo.

**Day 6 — Freelance**
- Set up/refresh Upwork + one other channel (Contra, Fiverr Pro, or a simple "hire me" section on your portfolio).
- Publish 2 project-catalog items from `freelance-kit.md`.
- Send 10 personalized outreach messages to small businesses/agencies (template included).

**Day 7 — Startup**
- Fill the pitch deck outline (`startup-kit.md`) into 10 slides.
- Create a simple landing page (reuse `index.html` with the startup section toggled, or a separate page) with a "Book a pilot" mailto form.
- Identify 10 potential design-partner users (privacy-conscious developers, researchers, local-first enthusiasts, small consultancies). Start conversations — don't ask for money yet.

---

## Ground rules for using this project in applications

1. **Be precise about what's real.** The project has real working code, real tests, and real infrastructure — say so with numbers. It does *not* have paying users, bundled offline speech models, or finished installers; say that when asked, and frame it as roadmap.
2. **Don't claim "production-grade security" or "military-grade biometrics."** It's a local-first single-user build with server-issued sessions, liveness checks, and a prototype voiceprint model. The `README.md` "Known limitations" section is your friend — it shows engineering maturity.
3. **One project, many lenses.** For an AI role, lead with the agent loop + Model Lab + biometric gate. For full-stack, lead with 68 API routes, SSE streaming, SQLite, Electron/Docker packaging, 138 tests; for security roles, lead with the ROE-gated 30-tool security workbench and the 161-tool read-only Cyber/AI-ML arsenal. For a startup, lead with the local-first privacy wedge and real OS control.
4. **The demo matters more than the repo.** Most reviewers will spend 60 seconds. Make the screenshots and 2-minute video excellent.
