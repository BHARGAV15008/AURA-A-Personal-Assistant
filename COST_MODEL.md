# AURA Cost Model (verified)

Recompute anytime: `python3 scripts/cost_model.py` (assumptions inline, output saved to `scripts/cost_results.json`).

## Published inputs (Z.ai list prices, Dec 2026)

GLM-4.6 input $0.60/M · cached input $0.11/M · output $2.20/M · GLM-4.5V $0.60/$1.80 · GLM-ASR ≈ $0.0024/min. **Assumption to re-verify:** TTS $0.015/min; Air-tier $0.20/$0.60.

## Engagement mix (60/30/10)

| Segment | msgs/mo | voice-min/mo | variable $/user/mo |
|---|---|---|---|
| Light | 100 | 5 | **0.307** |
| Typical | 300 | 30 | **1.219** |
| Heavy | 800 | 90 | **3.691** |
| **Blended** | | | **0.919** |

Levers: 70% prompt-cache hit on the stable persona prefix; cheap model tier for memory extraction; streaming tool calls (no extra orchestration round-trips).

## Scale table (revenue mix: 70% Free / 25% Plus ₹499 / 5% Pro ₹1,499; FX $1 = ₹83.5 → ARPU $2.39)

| MAU | LLM+voice | Infra | Total | $/MAU | Revenue | Gross margin |
|---|---|---|---|---|---|---|
| 1,000 | $919 | $60 | $979 | $0.98 | $2,392 | 59.1% |
| 10,000 | $9,189 | $300 | $9,489 | $0.95 | $23,916 | 60.3% |
| 100,000 | $91,888 | $2,300 | $94,188 | $0.94 | $239,162 | 60.6% |

**Break-even ≈ 4,160 MAU** with $6,000/mo fixed ops (contribution $1.44/MAU). Infrastructure stays < 3.5% of total cost at every scale.

## v2 additions (security + voice identity)

- ULTRON-V2 offline brain: $0 API cost (self-hosted via Ollama on existing hardware).
- Voice cloning GA (Phase 5): one small GPU lane; reference math from public self-hosting benchmarks — XTTS-2 on a single H100 spot handles ~10M chars/month for single-digit dollars of GPU time, i.e. negligible per-user at our volumes. Added to Phase 5 infra, not to the per-user table above.
