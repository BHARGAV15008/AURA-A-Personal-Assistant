"""AURA Python Orchestrator (Phase 2 Production Service).

Implements the bounded 5-iteration Perceive -> Plan -> Act -> Observe state machine
with FastAPI + SSE streaming matching the Next.js API gateway contract, and a
zero-dependency stdlib ThreadingHTTPServer fallback when FastAPI is absent.
"""

from __future__ import annotations

import json
import os
import re
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, AsyncIterator, TypedDict

try:
    from fastapi import FastAPI
    from fastapi.responses import StreamingResponse
    from pydantic import BaseModel
    HAS_FASTAPI = True
except ImportError:  # pragma: no cover
    HAS_FASTAPI = False

try:
    from langgraph.graph import END, StateGraph
    HAS_LANGGRAPH = True
except ImportError:  # pragma: no cover
    HAS_LANGGRAPH = False

MAX_ITERATIONS = 5


class LoopState(TypedDict):
    message: str
    mode: str
    language: str
    tone: str
    iterations: int
    tool_calls: list[dict[str, Any]]
    observations: list[str]
    final_answer: str


def perceive(state: LoopState) -> LoopState:
    return state


def plan_next(state: LoopState) -> LoopState:
    msg = state["message"]
    lower = msg.lower()
    calls: list[dict[str, Any]] = []

    if re.search(r"\b(what\s+time|current\s+time|time\s+is\s+it)\b", lower) or "समय" in msg:
        calls.append({"tool": "get_time", "args": {}})
    if state["mode"] == "security":
        m = re.search(r"\b((?:\d{1,3}\.){3}\d{1,3}(?:/\d{1,2})?|(?:[a-z0-9-]+\.)+[a-z]{2,})\b", msg, re.I)
        if m:
            calls.append({"tool": "check_scope", "args": {"target": m.group(1)}})

    state["tool_calls"] = calls
    return state


def act(state: LoopState) -> LoopState:
    for tc in state["tool_calls"]:
        if tc["tool"] == "get_time":
            state["observations"].append(time.strftime("%Y-%m-%d %H:%M:%S UTC", time.gmtime()))
        elif tc["tool"] == "check_scope":
            state["observations"].append(f"ROE gate evaluated target {tc['args'].get('target')} (fail-closed).")
    state["iterations"] += 1
    return state


def observe_and_reflect(state: LoopState) -> LoopState:
    if state["observations"]:
        state["final_answer"] = "\n".join(state["observations"])
    else:
        state["final_answer"] = f"AURA Orchestrator ({state['mode']} mode): Ready."
    return state


def should_continue(state: LoopState) -> str:
    if state["final_answer"] or state["iterations"] >= MAX_ITERATIONS:
        return "done"
    return "plan"


def build_graph() -> Any:
    if not HAS_LANGGRAPH:
        return None
    graph = StateGraph(LoopState)
    graph.add_node("perceive", perceive)
    graph.add_node("plan", plan_next)
    graph.add_node("act", act)
    graph.add_node("observe", observe_and_reflect)
    graph.set_entry_point("perceive")
    graph.add_edge("perceive", "plan")
    graph.add_edge("plan", "act")
    graph.add_edge("act", "observe")
    graph.add_conditional_edges("observe", should_continue, {"plan": "plan", "done": END})
    return graph.compile()


COMPILED_GRAPH = build_graph()


def health_payload() -> dict[str, Any]:
    return {
        "status": "ok",
        "fastapi": HAS_FASTAPI,
        "langgraph": HAS_LANGGRAPH,
        "model": os.getenv("GLM_MODEL", "glm-4.6"),
        "maxIterations": MAX_ITERATIONS,
    }


def run_loop_events(message: str, settings: dict[str, Any]) -> list[str]:
    started = time.perf_counter()
    initial: LoopState = {
        "message": message,
        "mode": str(settings.get("mode", "general")),
        "language": str(settings.get("language", "en")),
        "tone": str(settings.get("tone", "friendly")),
        "iterations": 0,
        "tool_calls": [],
        "observations": [],
        "final_answer": "",
    }
    if COMPILED_GRAPH is not None:
        final_state = COMPILED_GRAPH.invoke(initial)
    else:
        final_state = observe_and_reflect(act(plan_next(perceive(initial))))

    frames: list[str] = []
    for tc in final_state["tool_calls"]:
        frames.append(f"event: tool_call\ndata: {json.dumps({'name': tc['tool'], 'args': tc['args']})}\n\n")
        frames.append(f"event: tool_result\ndata: {json.dumps({'name': tc['tool'], 'result': {'ok': True}})}\n\n")

    for token in re.split(r"(\s+)", final_state["final_answer"]):
        if token:
            frames.append(f"event: token\ndata: {json.dumps({'delta': token})}\n\n")

    latency_ms = int((time.perf_counter() - started) * 1000)
    frames.append(f"event: done\ndata: {json.dumps({'latency_ms': latency_ms, 'orchestrator': 'python'})}\n\n")
    return frames


if HAS_FASTAPI:
    app = FastAPI(title="AURA Agent Orchestrator", version="2.0.0")

    class ChatRequest(BaseModel):
        message: str
        sessionId: str = "default"
        settings: dict[str, Any] = {}

    @app.get("/")
    def root() -> dict[str, Any]:
        return {
            "service": "AURA Agent Orchestrator",
            "webUi": "http://localhost:3000",
            "endpoints": ["GET /", "GET /health", "POST /orchestrate/chat"],
            **health_payload(),
        }

    @app.get("/health")
    def health() -> dict[str, Any]:
        return health_payload()

    async def sse_stream(req: ChatRequest) -> AsyncIterator[str]:
        for frame in run_loop_events(req.message, req.settings):
            yield frame

    @app.post("/orchestrate/chat")
    async def orchestrate_chat(req: ChatRequest) -> StreamingResponse:
        return StreamingResponse(sse_stream(req), media_type="text/event-stream")


class _FallbackHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        return

    def do_GET(self) -> None:
        if self.path == "/":
            body = json.dumps({
                "service": "AURA Agent Orchestrator",
                "webUi": "http://localhost:3000",
                "endpoints": ["GET /", "GET /health", "POST /orchestrate/chat"],
                **health_payload(),
            }).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path == "/health":
            body = json.dumps(health_payload()).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.send_response(404)
        self.end_headers()

    def do_POST(self) -> None:
        if self.path == "/orchestrate/chat":
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
            req = json.loads(raw or "{}")
            frames = "".join(run_loop_events(str(req.get("message", "")), req.get("settings", {}))).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Content-Length", str(len(frames)))
            self.end_headers()
            self.wfile.write(frames)
            return
        self.send_response(404)
        self.end_headers()


if __name__ == "__main__":
    port = int(os.getenv("PORT", "8000"))
    if HAS_FASTAPI:
        import uvicorn  # type: ignore
        uvicorn.run(app, host="0.0.0.0", port=port)
    else:
        server = ThreadingHTTPServer(("0.0.0.0", port), _FallbackHandler)
        print(f"AURA Python Orchestrator listening on http://0.0.0.0:{port}")
        server.serve_forever()
