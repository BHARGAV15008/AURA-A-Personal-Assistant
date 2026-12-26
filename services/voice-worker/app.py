"""AURA Production Voice Identity & Cloning Worker (Phase 5).

Slot for SpeechBrain ECAPA-TDNN speaker embeddings, AASIST anti-spoof
detection, pyannote diarization, and Coqui XTTS-v2 zero-shot voice cloning,
with a zero-dependency stdlib ThreadingHTTPServer fallback when FastAPI is absent.
"""

from __future__ import annotations

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

try:
    from fastapi import FastAPI
    from pydantic import BaseModel
    HAS_FASTAPI = True
except ImportError:  # pragma: no cover
    HAS_FASTAPI = False


def health_payload() -> dict[str, Any]:
    return {
        "status": "ready-slot",
        "fastapi": HAS_FASTAPI,
        "verifier": "speechbrain/spkrec-ecapa-voxceleb",
        "antispoof": "AASIST",
        "cloner": "coqui/XTTS-v2",
    }


def handle_verify(data: dict[str, Any]) -> dict[str, Any]:
    return {
        "profile_id": data.get("profile_id", ""),
        "challenge_token": data.get("challenge_token", ""),
        "engine": "ecapa-tdnn-slot",
        "note": "Mount SpeechBrain ECAPA-TDNN + AASIST weights for production GPU scoring.",
    }


def handle_clone(data: dict[str, Any]) -> dict[str, Any]:
    if not data.get("consent_verified", False):
        return {"ok": False, "error": "Consent declaration required before voice cloning."}
    return {
        "ok": True,
        "profile_id": data.get("profile_id", ""),
        "language": data.get("language", "en"),
        "engine": "xtts-v2-slot",
        "note": "Connect Coqui XTTS-v2 / F5-TTS GPU checkpoint for 24 kHz zero-shot audio.",
    }


if HAS_FASTAPI:
    app = FastAPI(title="AURA Voice Identity Worker", version="2.1.0")

    class VerifyRequest(BaseModel):
        profile_id: str
        audio_b64: str
        challenge_token: str

    class CloneRequest(BaseModel):
        profile_id: str
        text: str
        language: str = "en"
        consent_verified: bool = False

    @app.get("/")
    def root() -> dict[str, Any]:
        return {
            "service": "AURA Voice Identity Worker",
            "webUi": "http://localhost:3000",
            "endpoints": ["GET /", "GET /health", "POST /verify", "POST /clone"],
            **health_payload(),
        }

    @app.get("/health")
    def health() -> dict[str, Any]:
        return health_payload()

    @app.post("/verify")
    def verify_endpoint(req: VerifyRequest) -> dict[str, Any]:
        return handle_verify(req.model_dump())

    @app.post("/clone")
    def clone_endpoint(req: CloneRequest) -> dict[str, Any]:
        return handle_clone(req.model_dump())


class _FallbackHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        return

    def _send_json(self, payload: dict[str, Any], code: int = 200) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.path == "/":
            self._send_json({
                "service": "AURA Voice Identity Worker",
                "webUi": "http://localhost:3000",
                "endpoints": ["GET /", "GET /health", "POST /verify", "POST /clone"],
                **health_payload(),
            })
            return
        if self.path == "/health":
            self._send_json(health_payload())
            return
        self.send_response(404)
        self.end_headers()

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
        data = json.loads(raw or "{}")
        if self.path == "/verify":
            self._send_json(handle_verify(data))
            return
        if self.path == "/clone":
            self._send_json(handle_clone(data))
            return
        self.send_response(404)
        self.end_headers()


if __name__ == "__main__":
    port = int(os.getenv("PORT", "8001"))
    if HAS_FASTAPI:
        import uvicorn  # type: ignore
        uvicorn.run(app, host="0.0.0.0", port=port)
    else:
        server = ThreadingHTTPServer(("0.0.0.0", port), _FallbackHandler)
        print(f"AURA Voice Identity Worker listening on http://0.0.0.0:{port}")
        server.serve_forever()
