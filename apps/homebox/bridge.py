#!/usr/bin/env python3
"""AURA Home Box 8-Channel Relay & MQTT/Home Assistant LAN Bridge (Phase 4)."""

from __future__ import annotations

import json
import os
import urllib.request

AURA_URL = os.getenv("AURA_URL", "http://127.0.0.1:3000")
MQTT_BROKER = os.getenv("MQTT_BROKER", "127.0.0.1")
MQTT_PORT = int(os.getenv("MQTT_PORT", "1883"))


def fetch_devices() -> list[dict]:
    with urllib.request.urlopen(f"{AURA_URL}/api/devices", timeout=5) as resp:
        return json.loads(resp.read().decode("utf-8")).get("devices", [])


def build_mqtt_topics(devices: list[dict]) -> dict[str, dict]:
    return {
        f"aura/homebox/{dev['id']}/state": dev.get("state", {})
        for dev in devices
    }


if __name__ == "__main__":
    print(f"Home Box Bridge ready (MQTT={MQTT_BROKER}:{MQTT_PORT}, API={AURA_URL})")
