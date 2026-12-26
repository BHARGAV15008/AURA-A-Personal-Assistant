# AURA Security Operations (professional use)

AURA v2 includes a Security Workbench for its owner: a professional cybersecurity engineer (pentest, digital forensics, footprinting). This page is the operating contract.

## Rules of Engagement (ROE) — the hard gate

1. Every offensive-adjacent action requires an **active ROE record**: authorized targets (domains/IPs/CIDR), time window, authorization reference, notes — stored server-side.
2. The gate **fails closed**: no record, expired window, or out-of-scope target ⇒ refusal, audited. The model itself must call `check_scope` before suggesting actions against any target.
3. Every result carries a **REAL** or **SIMULATED** badge. Professionals must never mistake synthetic output for field data.
4. Legal-use banner is permanent in the UI: *authorized security work only*.

## Connector matrix (prototype state)

| Lane | Adapters | Execution |
|---|---|---|
| Recon / footprinting | whois, dig, theHarvester, sherlock + OSINT web search | dig **REAL** (binary verified); others SIMULATED; OSINT real & cited |
| Web / network testing | nmap, nikto, nuclei, sqlmap | SIMULATED, deterministic, ROE-gated → real local executors in production |
| Forensics | volatility3, binwalk, exiftool | SIMULATED lane reserved → analyst-workstation executors |
| Cracking / CTF | hashcat + Offline Lab | hashcat SIMULATED; **Offline Lab fully REAL** |
| Intelligence | cve_lookup, recon-report agent, keyword monitors | REAL, citation-backed |

**Offline Lab (all real, no simulation):** MD5/SHA-1/SHA-256/SHA-512, base64/hex/URL round-trips, JWT analyzer (exp/nbf/alg=none/weak-alg flags), URL & IP parser (private ranges, decimal-IP obfuscation detection), ROT13/Atbash, single-byte XOR brute with printable scoring.

## Dual security brain

- **Cloud:** GLM-4.6 — methodology, synthesis, reporting.
- **Offline:** **ULTRON-V2** 3B (Llama 3.2, cyber-tuned — Hugging Face `kashif0912/ULTRON-V2`) via Ollama for engagements where nothing may leave the machine.

## Methodology & reporting

PTES-style flow: scoping → recon → enumeration → vulnerability analysis → exploitation planning → **reporting** (exec summary, scoped findings with severity + remediation, cited). `recon-report` agent runs scheduled footprinting strictly inside ROE; keyword monitors watch CVE/exposure chatter and ring the notification bell.

## Ecosystem collaboration

| Project | Role |
|---|---|
| TerraRoot3/OpenUltron | execution-first desktop peer; MCP-style tool + scheduled-task interop |
| thiruking/ultron-voice | desktop voice front-end pattern (offline wake word, faster-whisper, OmniRoute, approval gates) |
| ULTRON-V2 (HF) | local cyber-intelligence model slot |
| open-tool/ultron | Android/Compose UI-test harness for the mobile shell |
| Maya AI (getmaya.online) | product benchmark encoded in the evaluation harness |
| PentestGPT / WhiteRabbitNeo | methodology references; alternate local model slots |

## Prohibited by design

- Autonomous execution against any target without an active ROE (technical impossibility, not policy).
- Silent destructive actions (tier-2 always requires explicit confirmation).
- Cloning a voice without the consent declaration on file.
- Presenting simulated results as field data (badges are non-removable).
