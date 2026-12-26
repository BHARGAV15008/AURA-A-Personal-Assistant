#!/usr/bin/env python3
"""JSON bridge for AURA's Python-backed Cyber & AI/ML arsenal tool packs.

Usage:
  python3 scripts/arsenal/bridge.py list
      -> {"ok": true, "tools": [{name, description, parameters, category, group}, ...]}

  echo '{"text": "..."}' | python3 scripts/arsenal/bridge.py run <tool_name>
      -> {"ok": true, "data": {...}} | {"ok": false, "error": "..."}

The packs are deterministic, local-first text/calculator/workspace scanners
ported from Dhiyami (105 defensive cyber tools + 56 AI/ML engineering tools).
Nothing in this bridge performs network requests or mutates the filesystem.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

_HERE = Path(__file__).resolve().parent
if str(_HERE) not in sys.path:
    sys.path.insert(0, str(_HERE))

import aiml_arsenal_pack as AIML  # noqa: E402
import cyber_arsenal_pack as CYBER  # noqa: E402


def _catalog() -> list[dict]:
    tools: list[dict] = []
    for pack, category in ((CYBER, "cyber"), (AIML, "aiml")):
        meta = pack.TOOL_METADATA
        for entry in pack.TOOLS:
            fn = entry.get("function", {})
            name = str(fn.get("name") or "")
            info = meta.get(name, {})
            tools.append(
                {
                    "name": name,
                    "description": str(fn.get("description") or ""),
                    "parameters": fn.get("parameters") or {"type": "object", "properties": {}},
                    "category": category,
                    "group": str(info.get("group") or ""),
                }
            )
    return tools


def _run(name: str, args: dict) -> dict:
    if name in CYBER.NAMES:
        res = CYBER.run_structured(name, args)
        res.setdefault("category", "cyber")
        return res
    if name in AIML.NAMES:
        res = AIML.run_structured(name, args)
        res.setdefault("category", "aiml")
        return res
    return {"ok": False, "error": f"Unknown arsenal tool: {name}"}


def main() -> int:
    cmd = sys.argv[1] if len(sys.argv) > 1 else "list"
    if cmd == "list":
        print(json.dumps({"ok": True, "tools": _catalog()}, ensure_ascii=False))
        return 0
    if cmd == "run":
        if len(sys.argv) < 3:
            print(json.dumps({"ok": False, "error": "Tool name required."}))
            return 2
        raw = sys.stdin.read().strip() or "{}"
        try:
            args = json.loads(raw)
            if not isinstance(args, dict):
                args = {"text": str(args)}
        except ValueError as exc:
            print(json.dumps({"ok": False, "error": f"Invalid JSON args: {exc}"}))
            return 2
        try:
            result = _run(sys.argv[2], args)
        except Exception as exc:  # noqa: BLE001 - report tool errors as JSON
            print(json.dumps({"ok": False, "error": f"{type(exc).__name__}: {exc}"}))
            return 0
        print(json.dumps({"ok": True, "data": result}, ensure_ascii=False, default=str))
        return 0
    print(json.dumps({"ok": False, "error": f"Unknown command: {cmd}"}))
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
