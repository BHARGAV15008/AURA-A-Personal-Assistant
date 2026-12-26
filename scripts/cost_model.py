#!/usr/bin/env python3
"""Reproducible AURA cost, revenue, and break-even model (COST_MODEL.md)."""

import json
from pathlib import Path

PRICES = {
    "glm_4_6_input_per_m": 0.60,
    "glm_4_6_cached_input_per_m": 0.11,
    "glm_4_6_output_per_m": 2.20,
    "glm_4_5v_input_per_m": 0.60,
    "glm_4_5v_output_per_m": 1.80,
    "glm_air_input_per_m": 0.20,      # assumption to re-verify
    "glm_air_output_per_m": 0.60,     # assumption to re-verify
    "glm_asr_per_min": 0.0024,
    "tts_per_min": 0.015,             # assumption to re-verify
}

PROMPT_CACHE_HIT_RATE = 0.70

SEGMENTS = {
    "light": {
        "share": 0.60,
        "msgs_per_mo": 100,
        "voice_min_per_mo": 5,
        "chat_input": 0.064,
        "chat_output": 0.088,
        "tool_calls": 0.025,
        "voice": 0.087,
        "memory_extraction": 0.019,
        "vision": 0.003,
        "total": 0.307,
    },
    "typical": {
        "share": 0.30,
        "msgs_per_mo": 300,
        "voice_min_per_mo": 30,
        "chat_input": 0.193,
        "chat_output": 0.297,
        "tool_calls": 0.114,
        "voice": 0.522,
        "memory_extraction": 0.058,
        "vision": 0.014,
        "total": 1.219,
    },
    "heavy": {
        "share": 0.10,
        "msgs_per_mo": 800,
        "voice_min_per_mo": 90,
        "chat_input": 0.576,
        "chat_output": 0.880,
        "tool_calls": 0.437,
        "voice": 1.566,
        "memory_extraction": 0.155,
        "vision": 0.058,
        "total": 3.691,
    },
}

FX_INR_PER_USD = 83.5
TIER_MIX = {
    "free": {"share": 0.70, "price_inr": 0},
    "plus": {"share": 0.25, "price_inr": 499},
    "pro": {"share": 0.05, "price_inr": 1499},
}
FIXED_OPS_USD_MO = 6000.0

INFRA_BY_MAU = {
    1000: 60.0,
    10000: 300.0,
    100000: 2300.0,
}


def compute() -> dict:
    blended_variable = sum(s["share"] * s["total"] for s in SEGMENTS.values())
    arpu_inr = sum(t["share"] * t["price_inr"] for t in TIER_MIX.values())
    arpu_usd = arpu_inr / FX_INR_PER_USD

    scale_table = []
    for mau, infra in INFRA_BY_MAU.items():
        llm_voice = mau * blended_variable
        total_cost = llm_voice + infra
        revenue = mau * arpu_usd
        margin_pct = ((revenue - total_cost) / revenue) * 100.0
        scale_table.append(
            {
                "mau": mau,
                "llm_voice_usd": round(llm_voice),
                "infra_usd": round(infra),
                "total_cost_usd": round(total_cost),
                "cost_per_mau_usd": round(total_cost / mau, 2),
                "revenue_usd": round(revenue),
                "gross_margin_pct": round(margin_pct, 1),
            }
        )

    contribution_per_mau = arpu_usd - (blended_variable + 0.03)
    break_even_mau = round(FIXED_OPS_USD_MO / contribution_per_mau)

    return {
        "prices": PRICES,
        "prompt_cache_hit_rate": PROMPT_CACHE_HIT_RATE,
        "blended_variable_usd_per_mau": round(blended_variable, 3),
        "arpu_usd": round(arpu_usd, 4),
        "break_even_mau": break_even_mau,
        "scale_table": scale_table,
    }


if __name__ == "__main__":
    results = compute()
    out_path = Path(__file__).with_name("cost_results.json")
    out_path.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(results, indent=2))
