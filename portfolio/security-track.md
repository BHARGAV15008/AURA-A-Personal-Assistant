# Security Career Track

You said you also want to target **security roles**: Security Engineer, Penetration Tester, Network Security Engineer, Security Analyst, Network/System Administrator, and System Security Engineer.

Here's the honest situation and the plan to use it.

## What AURA proves vs. what it doesn't

**What AURA genuinely proves (talk about this):**
- **Security engineering** — you built an authentication boundary with server-issued sessions, middleware enforcement, and tests for bypass attempts. That's directly relevant to Security Engineer / AppSec / IAM roles.
- **Secure coding instincts** — no `eval`/`new Function` in the custom-tool expression evaluator (an allow-listed parser instead), shell injection resistance tested, URL scheme validation, redaction before storage/display/voice.
- **Threat modelling and safety design** — tiered tool permissions (T0/T1/T2), Rules of Engagement scope gating that fails closed (`ROE_REFUSAL`), REAL vs SIMULATED labelling so operators aren't misled, audit chain.
- **Systems and Linux admin** — capability detection across Sway/Wayland/X11, IPC protocol implementation (framed Unix sockets), process inspection, Electron/Docker packaging, cross-desktop fallbacks.
- **Security tooling literacy** — offline crypto lab (hashing, JWT, URL/IP checks, XOR, encodings), 30 system/network/security/research tools, CVE lookup patterns.
- **Quality discipline** — 135 automated tests, including auth bypass and ROE refusal tests.

**What AURA does NOT prove (don't let the resume imply otherwise):**
- Real penetration testing engagements, CVEs, bug bounty payouts, or client assessments.
- Production SOC/blue-team operations, SIEM/SOAR, incident response experience.
- Certifications (Security+, Network+, CEH, OSCP, etc.) — unless you separately hold them.
- That you "built a hacking tool" — the security workbench is defensive/authorized-testing oriented and ROE-gated. Present it that way.

**The fix:** pair AURA with verifiable security credentials and practice evidence. Below is a concrete path.

---

## Resume variants

### Variant A — Security Engineer / Application Security Engineer

**Summary**
> Security-minded software engineer building local-first AI systems with an emphasis on safe execution boundaries. Designed and implemented a server-issued biometric session gate, fail-closed Rules-of-Engagement scoping, tiered tool permissions, output redaction, and audit logging across 68 API routes. Comfortable across TypeScript/Next.js, SQLite, Electron, Docker, and Linux desktop automation. Currently deepening hands-on offensive/defensive security practice toward [Security+ / OSCP target].

**Project entry — AURA (bullets to pick 3–4)**
- Designed and implemented a server-issued biometric session architecture (voiceprint + multi-frame face liveness) enforced by middleware; eliminated client-asserted auth headers and added regression tests for bypass attempts.
- Built fail-closed Rules-of-Engagement gating (`requireScope`) for target-touching tools, with explicit REAL/SIMULATED execution badges, audit chain, and action receipts.
- Implemented tiered tool permissions (Tier 0/1/2), pre-execution confirmation for side-effecting actions, and redaction of secrets before display, TTS, and storage.
- Wrote a deterministic allow-listed expression parser for custom tools (no `eval`/`new Function`) and validated shell/HTTP parameterisation against injection.
- Packaged the app for production with a multi-stage Docker image and Electron standalone server spawn; ran 135 automated tests and a 40-scenario agent benchmark.

### Variant B — Penetration Tester / Security Analyst (entry/junior)

Lead with labs, certs, and methodology first; show AURA as the engineering proof point.

**Summary**
> Aspiring penetration tester with a strong engineering foundation. Built a local-first AI assistant from scratch with a security workbench (ROE scoping, offline crypto lab, audit trail) and a server-enforced biometric auth gate. Hands-on with Linux, networking fundamentals, web/API security testing, and scripting (TypeScript/Next.js, Python, Bash). Actively solving CTFs and documenting methodology in [blog/portfolio].

**Project entry — Security Workbench in AURA**
- Built an offline crypto lab (hashes, JWT inspection, URL/IP validation, XOR, encodings) and 30 professional system/network/security/research tools with REAL/SIMULATED badges.
- Implemented Rules-of-Engagement scope validation that fails closed before any target-touching action, plus an append-style audit chain for traceability.
- Hardened API access with middleware-enforced session checks and regression tests for spoofed headers and weak/liveness-less biometric submissions.
- (Add lab achievements as you get them: "Solved X TryHackMe/HackTheBox rooms including ...", "Completed ...", "Found ... in ... lab")

### Variant C — Network Security / System Security Engineer

**Summary**
> Systems and security engineer with hands-on Linux administration, desktop automation (Wayland/Sway/X11), capability detection, IPC, containerisation, and secure application design. Built a complete local-first AI assistant with real OS control, a persistent Sway IPC pointer client, gesture runtime, and a permissioned tool/security layer.

**Project entry — Systems & OS control**
- Implemented a persistent Unix-socket client for the framed `i3-ipc` protocol with request timeouts and clean reconnection; added `swaymsg` and `xdotool` fallbacks with capability reporting across Wayland/X11.
- Built capability-probing desktop control (wtype, grim, wl-copy, playerctl, brightnessctl) with graceful degradation when binaries are missing.
- Delivered multi-stage Docker image (unprivileged user, persistent volume) and Electron desktop packaging on a loopback-only bundled server.
- Added 28 Vitest files / 135 tests covering IPC framing, pointer backends, filesystem path allow/block rules, auth bypass, and ROE refusals.

### Variant D — Network / System Administrator (with security emphasis)

Lead with Linux, automation, services, and reliability; AURA as "automation engineering" proof.

- Implemented filesystem safety layer: allowed-root enforcement, traversal normalisation, blocked system paths (`/etc`, `/proc`, `/sys`, ...), 2 MB read cap, and confirmation-gated deletion, with tests.
- Built background workflow scheduler (interval/ISO schedules, per-run audit records, failure stops) and task notification pipeline with SQLite persistence.
- Automated OS actions via native tooling and a gesture-driven computer-vision runtime (local MediaPipe models, adaptive double-clap detection).
- Packaged services with Docker (`docker-compose`, persistent volume) and a standalone Next.js production build.

---

## Credential & lab roadmap (close the gap fast)

Do these in the order that matches your target:

| Priority | Step | Why it matters |
|---|---|---|
| 1 | **Networking fundamentals**: TCP/IP, HTTP, DNS, TLS, subnetting, routing, firewalls | Every security/network role assumes this. Free: Cisco Networking Academy "Networking Basics", Cloudflare Learning Center |
| 2 | **One foundational cert** (within 1–3 months): CompTIA Network+ or Security+ (or ISC2 CC — free training) | HR filters and confirms breadth |
| 3 | **Hands-on labs** (ongoing): TryHackMe (beginner path → Jr Penetration Tester), HackTheBox Starting Point, PortSwigger Web Security Academy | Evidence beats claims. Keep a public lab log/blog |
| 4 | **Linux administration**: permissions, systemd, networking, logs, bash scripting | You already have a head start from this project — document it |
| 5 | **Web/API security**: OWASP Top 10, Burp Suite basics, ffuf, sqlmap (legal labs only) | Core for pentest/AppSec roles |
| 6 | **One advanced cert track** (3–9 months): eJPT → OSCP for pentest; Blue Team Level 1 for SOC/blue team | Signals commitment; only pursue if targeting that track |
| 7 | **Publish**: 3–5 write-ups of labs/cert progress on a blog/Medium/Writeups repo | Recruiters and hiring managers can verify |

**While applying:** take the free ISC2 CC training, start TryHackMe's beginner path, and begin a write-ups repo this week. Mention "currently pursuing [X]" on the resume — never imply you hold it.

---

## Security interview talking points from AURA

Use these STAR-style answers:

1. **"Tell me about securing a feature."** → Biometric gate: threat = client-forged unlock; fix = server-issued single-use challenge + SQLite session + middleware; verification = bypass attempt tests.
2. **"How do you handle dangerous actions in an agent?"** → Tiers + confirmation + ROE fail-closed + REAL/SIMULATED badges + audit trail. Emphasise *fail closed*.
3. **"What's an injection risk in tool calling?"** → Custom shell tools substitute arguments via a safe mechanism (tested with `; touch` payload) and are auto-promoted to Tier 2; expression templates use a strict parser, not `eval`.
4. **"How do you avoid leaking secrets?"** → Redaction before storage, display, and speech; env keys only server-side; no raw secrets in tool results.
5. **"Multi-frame liveness — why?"** → Single-frame descriptors can be replayed; require 6–60 frames ≥ 400 ms, geometry consistency, random action, descriptor cosine ≥ 0.68. State the limits honestly (not anti-spoofing certified).

---

## What to clearly *not* say

- ❌ "Penetration testing experience" — until you have labs/engagements to point to.
- ❌ "Built an offensive hacking tool" — it's an ROE-gated defensive workbench.
- ❌ "Biometric-grade / bank-level security" — say "server-issued sessions, liveness challenge, prototype voiceprint".
- ❌ "Certified in ..." — unless you hold the certification.
- ✅ Instead: "Built the security boundary and tests for a real system; currently completing X and documenting Y labs."

---

## Application targets by title

Search for these titles with the corresponding resume variant:

| Variant | Job titles to search | Seniority fit |
|---|---|---|
| A | Security Engineer, Application Security Engineer, Product Security Engineer, AI Security Engineer | Junior–Mid |
| B | Security Analyst, SOC Analyst, Junior Penetration Tester, Vulnerability Assessment Analyst | Entry–Junior |
| C | Network Security Engineer, Systems Security Engineer, Infrastructure Engineer | Junior–Mid |
| D | System Administrator, Network Administrator, DevOps Engineer (with security) | Entry–Mid |

For AI-related security roles (very hot in 2026): "AI Security Engineer", "LLM Security", "AI Safety Engineer" — combine the AURA case study with OWASP Top 10 for LLM Applications study evidence.
