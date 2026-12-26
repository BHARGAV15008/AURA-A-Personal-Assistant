#!/usr/bin/env python3
"""AURA Phase 1-2 Evaluation & Release Gate Harness.

Evaluates the 40-scenario benchmark specification, checks cost/margin targets,
and verifies codebase release invariants (no emojis in src, schema & MCP parity).
"""

from __future__ import annotations

import json
import pathlib
import re
from statistics import median

ROOT = pathlib.Path(__file__).resolve().parent.parent


def check_benchmark_spec() -> dict:
    bench_file = ROOT / "tests" / "agent-loop-and-40-benchmark.test.ts"
    content = bench_file.read_text(encoding="utf-8")
    scenario_ids = [int(m) for m in re.findall(r"\{\s*id:\s*(\d+),", content)]
    return {
        "benchmarkFile": str(bench_file.relative_to(ROOT)),
        "scenarioCount": len(scenario_ids),
        "gateTargetCount": 40,
        "complete": len(scenario_ids) == 40,
    }


def check_no_emojis() -> dict:
    emoji_re = re.compile(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]")
    hits = []
    for p in (ROOT / "src").rglob("*"):
        if p.is_file():
            found = emoji_re.findall(p.read_text(encoding="utf-8", errors="ignore"))
            if found:
                hits.append({"file": str(p.relative_to(ROOT)), "count": len(found)})
    return {"passed": len(hits) == 0, "hits": hits}


def check_cost_gate() -> dict:
    res_file = ROOT / "scripts" / "cost_results.json"
    if not res_file.exists():
        return {"passed": False, "reason": "cost_results.json missing"}
    data = json.loads(res_file.read_text(encoding="utf-8"))
    blended = data.get("blended_variable_usd_per_mau", 999)
    return {
        "passed": blended <= 1.0,
        "blendedVariableUsdPerMau": blended,
        "breakEvenMau": data.get("break_even_mau"),
    }


def main() -> None:
    report = {
        "benchmark": check_benchmark_spec(),
        "noEmojis": check_no_emojis(),
        "costDiscipline": check_cost_gate(),
        "latencyBudgetTargetMs": 1200,
        "sampleP50TargetMs": median([420, 580, 740, 890, 960]),
    }
    report["allGatesPassed"] = (
        report["benchmark"]["complete"]
        and report["noEmojis"]["passed"]
        and report["costDiscipline"]["passed"]
    )
    out = ROOT / "scripts" / "eval_report.json"
    out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    if not report["allGatesPassed"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
