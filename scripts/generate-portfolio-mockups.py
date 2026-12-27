#!/usr/bin/env python3
"""Generate illustrative UI mockups for the AURA portfolio page.

The OpenCode image model isn't available on this account, so these are
hand-built SVG mockups rendered to PNG with rsvg-convert. They are clearly
labelled "ILLUSTRATIVE MOCKUP" and are meant to be replaced with real
screenshots (see portfolio/screenshots/README.md).

Usage: PORTFOLIO_NAME="Your Name" python3 scripts/generate-portfolio-mockups.py
Output: portfolio/screenshots/NN-*.png (+ SVG sources in portfolio/screenshots/src/)
"""
from __future__ import annotations

import html
import math
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "portfolio" / "screenshots"
SRC = OUT / "src"

W, H = 1600, 1000
SB = 236  # sidebar width

FONT = "Noto Sans, DejaVu Sans, Liberation Sans, sans-serif"
# Set PORTFOLIO_NAME in the environment when regenerating (no personal data baked in).
PERSON_NAME = os.environ.get("PORTFOLIO_NAME", "Your Name")
MONO = "Noto Sans Mono, DejaVu Sans Mono, monospace"

C = {
    "bg0": "#060a14",
    "bg1": "#0b1222",
    "bg2": "#0f172a",
    "card": "#111a2e",
    "card2": "#0d1526",
    "border": "#1f2c44",
    "border2": "#2a3b5c",
    "text": "#e8eef9",
    "muted": "#93a4c3",
    "dim": "#63748f",
    "cyan": "#38bdf8",
    "cyan2": "#0ea5e9",
    "violet": "#a78bfa",
    "violet2": "#7c3aed",
    "green": "#34d399",
    "amber": "#fbbf24",
    "red": "#f87171",
    "pink": "#f472b6",
}

NAV = [
    ("Home", "home"),
    ("Dashboard", "dash"),
    ("Chat", "chat"),
    ("Voice & Vault", "voice"),
    ("Digitalisation", "doc"),
    ("Visualisation", "graph"),
    ("Memory", "chip"),
    ("Knowledge", "book"),
    ("Tools", "tool"),
    ("Model Lab", "flask"),
    ("Agents & Tasks", "robot"),
    ("Security", "shield"),
    ("Gesture Control", "hand"),
    ("Settings", "gear"),
]


def esc(s: str) -> str:
    return html.escape(str(s), quote=True)


def t(x, y, s, size=13, fill=None, weight=400, anchor="start", opacity=1.0, family=FONT, spacing=None):
    extra = f' letter-spacing="{spacing}"' if spacing else ""
    return (
        f'<text x="{x}" y="{y}" font-family="{family}" font-size="{size}" '
        f'fill="{fill or C["text"]}" font-weight="{weight}" text-anchor="{anchor}" '
        f'opacity="{opacity}"{extra}>{esc(s)}</text>'
    )


def rect(x, y, w, h, rx=0, fill=None, stroke=None, sw=1, opacity=1.0, extra=""):
    s = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
    return (
        f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" '
        f'fill="{fill or "none"}" opacity="{opacity}"{s}{extra}/>'
    )


def line(x1, y1, x2, y2, stroke=None, sw=1, opacity=1.0, dash=None):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    return (
        f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{stroke or C["border"]}" '
        f'stroke-width="{sw}" opacity="{opacity}" stroke-linecap="round"{d}/>'
    )


def circle(cx, cy, r, fill="none", stroke=None, sw=1, opacity=1.0):
    s = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ""
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}" opacity="{opacity}"{s}/>'


def pill(x, y, label, color=None, bg=None, size=10.5, padx=9, h=22, weight=600, anchor="start", mono=False):
    color = color or C["cyan"]
    bg = bg or color
    # rough width estimate for pill background
    cw = size * (0.60 if not mono else 0.63)
    tw = len(label) * cw
    w = tw + padx * 2
    if anchor == "end":
        x = x - w
    elif anchor == "middle":
        x = x - w / 2
    out = rect(x, y, w, h, h / 2, fill=bg, opacity=0.14) + rect(
        x, y, w, h, h / 2, stroke=color, opacity=0.38
    )
    out += t(x + padx, y + h / 2 + size * 0.36, label, size=size, fill=color, weight=weight,
             family=MONO if mono else FONT)
    return out


def card(x, y, w, h, fill=None, stroke=None, rx=16, opacity=1.0):
    return rect(x, y, w, h, rx, fill=fill or C["card"], stroke=stroke or C["border"], sw=1, opacity=opacity)


def icon(kind, x, y, color=None, scale=1.0, sw=1.6):
    """Simple 18x18 line icons drawn around (x,y) top-left."""
    col = color or C["muted"]
    g = f'<g transform="translate({x},{y}) scale({scale})" fill="none" stroke="{col}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">'
    if kind == "home":
        g += '<path d="M2 8.5 L9 2.5 L16 8.5"/><path d="M4 8 V15.5 H14 V8"/><path d="M7.5 15.5 V11 H10.5 V15.5"/>'
    elif kind == "dash":
        g += '<rect x="2.5" y="2.5" width="5" height="5" rx="1"/><rect x="10.5" y="2.5" width="5" height="5" rx="1"/><rect x="2.5" y="10.5" width="5" height="5" rx="1"/><rect x="10.5" y="10.5" width="5" height="5" rx="1"/>'
    elif kind == "chat":
        g += '<path d="M2.5 3.5 H15.5 V12 H8 L4.5 15 V12 H2.5 Z"/><path d="M5.5 6.5 H12.5"/><path d="M5.5 9 H10"/>'
    elif kind == "voice":
        g += '<rect x="6.5" y="2" width="5" height="9" rx="2.5"/><path d="M3.5 8.5 a5.5 5.5 0 0 0 11 0"/><path d="M9 14 V16.5"/>'
    elif kind == "doc":
        g += '<path d="M4 2.5 H11 L14.5 6 V15.5 H4 Z"/><path d="M11 2.5 V6 H14.5"/><path d="M6.5 9 H11.5"/><path d="M6.5 12 H11.5"/>'
    elif kind == "graph":
        g += '<circle cx="9" cy="9" r="2"/><circle cx="3" cy="4" r="1.4"/><circle cx="15" cy="4" r="1.4"/><circle cx="3.5" cy="14.5" r="1.4"/><circle cx="14.5" cy="14.5" r="1.4"/><path d="M7.4 7.6 L4.1 4.9"/><path d="M10.6 7.6 L13.9 4.9"/><path d="M7.6 10.4 L4.6 13.6"/><path d="M10.4 10.4 L13.4 13.6"/>'
    elif kind == "chip":
        g += '<rect x="5" y="5" width="8" height="8" rx="1.5"/><path d="M7.5 2.5 V5 M10.5 2.5 V5 M7.5 13 V15.5 M10.5 13 V15.5 M2.5 7.5 H5 M2.5 10.5 H5 M13 7.5 H15.5 M13 10.5 H15.5"/>'
    elif kind == "book":
        g += '<path d="M2.5 4 C4.5 3 7 3 9 4.5 C11 3 13.5 3 15.5 4 V14 C13.5 13 11 13 9 14.5 C7 13 4.5 13 2.5 14 Z"/><path d="M9 4.5 V14.5"/>'
    elif kind == "tool":
        g += '<path d="M12.5 2.5 a4 4 0 0 0 -4.8 5.2 L2.5 12.8 L5.2 15.5 L10.3 10.4 a4 4 0 0 0 5.2 -4.8 L12.8 8.4 L9.6 5.2 Z"/>'
    elif kind == "flask":
        g += '<path d="M6.5 2.5 H11.5 M7.5 2.5 V7 L3 14.5 a1.5 1.5 0 0 0 1.3 2 H13.7 a1.5 1.5 0 0 0 1.3 -2 L10.5 7 V2.5"/><path d="M5.4 11 H12.6"/>'
    elif kind == "robot":
        g += '<rect x="3" y="6" width="12" height="9" rx="2"/><circle cx="6.8" cy="10" r="1" fill="currentColor"/><circle cx="11.2" cy="10" r="1" fill="currentColor"/><path d="M9 2.5 V6"/><path d="M6.5 13 H11.5"/><path d="M1.5 9.5 V12.5 M16.5 9.5 V12.5"/>'
    elif kind == "shield":
        g += '<path d="M9 2 L15 4.2 V9 C15 12.6 12.4 15.2 9 16.5 C5.6 15.2 3 12.6 3 9 V4.2 Z"/><path d="M6.3 9.2 L8.2 11.1 L11.9 7.4"/>'
    elif kind == "hand":
        g += '<path d="M5 9 V4.2 a1.2 1.2 0 0 1 2.4 0 V8 M7.4 8 V3 a1.2 1.2 0 0 1 2.4 0 V8 M9.8 8 V3.8 a1.2 1.2 0 0 1 2.4 0 V9 M12.2 9 V5.8 a1.2 1.2 0 0 1 2.2 0.6 V11 C14.4 14 12.4 16 9.4 16 C7.2 16 5.8 14.8 4.6 12.8 L3.2 10.2 a1.2 1.2 0 0 1 2 -1.2 L5.4 10"/>'
    elif kind == "gear":
        g += '<circle cx="9" cy="9" r="2.6"/><path d="M9 1.8 V4 M9 14 V16.2 M1.8 9 H4 M14 9 H16.2 M3.9 3.9 L5.5 5.5 M12.5 12.5 L14.1 14.1 M14.1 3.9 L12.5 5.5 M5.5 12.5 L3.9 14.1"/>'
    else:
        g += '<circle cx="9" cy="9" r="5"/>'
    return g + "</g>"


DEFS = f"""
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#070c17"/>
    <stop offset="0.55" stop-color="#0a1120"/>
    <stop offset="1" stop-color="#0c1326"/>
  </linearGradient>
  <linearGradient id="sidebar" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#0a1020"/>
    <stop offset="1" stop-color="#070c16"/>
  </linearGradient>
  <radialGradient id="orb" cx="50%" cy="45%" r="55%">
    <stop offset="0" stop-color="#e0fbff"/>
    <stop offset="0.25" stop-color="#7dd3fc"/>
    <stop offset="0.55" stop-color="#6366f1"/>
    <stop offset="0.82" stop-color="#3b1d8f"/>
    <stop offset="1" stop-color="#120a2e"/>
  </radialGradient>
  <radialGradient id="orbGlow" cx="50%" cy="50%" r="50%">
    <stop offset="0" stop-color="#38bdf8" stop-opacity="0.55"/>
    <stop offset="0.45" stop-color="#6366f1" stop-opacity="0.25"/>
    <stop offset="1" stop-color="#6366f1" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="violetGlow" cx="50%" cy="50%" r="50%">
    <stop offset="0" stop-color="#a78bfa" stop-opacity="0.45"/>
    <stop offset="1" stop-color="#a78bfa" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="greenGlow" cx="50%" cy="50%" r="50%">
    <stop offset="0" stop-color="#34d399" stop-opacity="0.5"/>
    <stop offset="1" stop-color="#34d399" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#38bdf8"/>
    <stop offset="1" stop-color="#818cf8"/>
  </linearGradient>
  <linearGradient id="cardGrad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#141f36" stop-opacity="0.92"/>
    <stop offset="1" stop-color="#0e1729" stop-opacity="0.92"/>
  </linearGradient>
  <linearGradient id="barGrad" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#38bdf8"/>
    <stop offset="1" stop-color="#a78bfa"/>
  </linearGradient>
  <linearGradient id="barGrad2" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#34d399"/>
    <stop offset="1" stop-color="#38bdf8"/>
  </linearGradient>
  <linearGradient id="userBubble" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#1d4ed8" stop-opacity="0.55"/>
    <stop offset="1" stop-color="#0ea5e9" stop-opacity="0.35"/>
  </linearGradient>
  <filter id="soft" x="-50%" y="-50%" width="200%" height="200%">
    <feGaussianBlur stdDeviation="9"/>
  </filter>
  <filter id="soft2" x="-50%" y="-50%" width="200%" height="200%">
    <feGaussianBlur stdDeviation="3"/>
  </filter>
</defs>
"""


def frame(active: str, title: str, subtitle: str = "", badge: str | None = None, badge_color: str | None = None, right_html: str = ""):
    """Common shell: background, sidebar, top bar. Main area starts x=SB."""
    parts = [f'<rect width="{W}" height="{H}" fill="url(#bg)"/>']
    # ambient glows
    parts.append(circle(SB + 520, 330, 340, fill="url(#orbGlow)", opacity=0.20))
    parts.append(circle(1480, 860, 320, fill="url(#violetGlow)", opacity=0.16))

    # sidebar
    parts.append(rect(0, 0, SB, H, fill="url(#sidebar)"))
    parts.append(line(SB, 0, SB, H, stroke=C["border"], opacity=0.9))
    # brand
    parts.append(circle(38, 44, 16, fill="url(#orb)"))
    parts.append(circle(38, 44, 22, stroke=C["cyan"], opacity=0.25))
    parts.append(t(64, 42, "AURA", 19, C["text"], 700, spacing=2.5))
    parts.append(t(64, 59, "LOCAL-FIRST ASSISTANT", 8.5, C["dim"], 600, spacing=1.4))

    y = 92
    for label, ico in NAV:
        is_active = label == active
        if is_active:
            parts.append(rect(12, y - 16, SB - 24, 34, 9, fill=C["cyan"], opacity=0.10))
            parts.append(rect(12, y - 16, SB - 24, 34, 9, stroke=C["cyan"], opacity=0.35))
            parts.append(rect(0, y - 12, 3, 26, 1.5, fill=C["cyan"]))
        parts.append(icon(ico, 26, y - 9, C["cyan"] if is_active else C["dim"], 1.0))
        parts.append(t(56, y + 4, label, 12.5, C["text"] if is_active else C["muted"], 600 if is_active else 400))
        y += 38

    # sidebar footer
    parts.append(line(20, 878, SB - 20, 878, stroke=C["border"]))
    parts.append(circle(32, 902, 4, fill=C["green"]))
    parts.append(t(44, 906, "Local · SQLite", 11, C["muted"], 500))
    parts.append(t(24, 930, "15-min verified session", 10, C["dim"]))
    parts.append(circle(36, 958, 13, fill=C["violet2"], opacity=0.55))
    parts.append(t(36, 962, "Y", 11, C["text"], 700, anchor="middle"))
    parts.append(t(58, 956, PERSON_NAME, 11.5, C["text"], 600))
    parts.append(t(58, 970, "Personal workspace", 9.5, C["dim"]))

    # top bar
    parts.append(rect(SB, 0, W - SB, 68, fill="#0a1120", opacity=0.72))
    parts.append(line(SB, 68, W, 68, stroke=C["border"], opacity=0.8))
    parts.append(t(SB + 28, 36, title, 21, C["text"], 700))
    if subtitle:
        parts.append(t(SB + 28, 55, subtitle, 11, C["muted"]))
    if badge:
        parts.append(pill(W - 388, 23, badge, color=badge_color or C["green"], h=24, size=10.5, anchor="end"))
    parts.append(right_html)
    # watermark
    parts.append(t(W - 24, H - 18, "ILLUSTRATIVE UI MOCKUP · REPLACE WITH REAL CAPTURE", 9.5, C["dim"], 600, anchor="end", spacing=1.1))
    return "".join(parts)


def save(name: str, body: str):
    SRC.mkdir(parents=True, exist_ok=True)
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">'
        + DEFS
        + body
        + "</svg>"
    )
    svg_path = SRC / f"{name}.svg"
    png_path = OUT / f"{name}.png"
    svg_path.write_text(svg, encoding="utf-8")
    r = subprocess.run(
        ["rsvg-convert", "-w", str(W), "-h", str(H), str(svg_path), "-o", str(png_path)],
        capture_output=True,
        text=True,
    )
    if r.returncode != 0:
        print(f"FAILED {name}: {r.stderr}", file=sys.stderr)
        sys.exit(1)
    print(f"wrote {png_path.relative_to(ROOT)}")


def topbar_controls(verified=True):
    out = ""
    out += rect(W - 360, 22, 110, 26, 13, fill=C["card"], stroke=C["border"])
    out += t(W - 305, 39, "Ctrl K", 10, C["muted"], 600, anchor="middle", family=MONO)
    if verified:
        out += rect(W - 236, 22, 150, 26, 13, fill=C["green"], opacity=0.10)
        out += rect(W - 236, 22, 150, 26, 13, stroke=C["green"], opacity=0.3)
        out += circle(W - 218, 35, 3.5, fill=C["green"])
        out += t(W - 208, 39, "Session verified", 10.5, C["green"], 600)
    else:
        out += rect(W - 236, 22, 150, 26, 13, fill=C["red"], opacity=0.10)
        out += rect(W - 236, 22, 150, 26, 13, stroke=C["red"], opacity=0.3)
        out += circle(W - 218, 35, 3.5, fill=C["red"])
        out += t(W - 208, 39, "Vault locked", 10.5, C["red"], 600)
    out += circle(W - 58, 35, 15, fill=C["violet2"], opacity=0.5)
    out += t(W - 58, 39, "Y", 11, C["text"], 700, anchor="middle")
    return out


# =====================================================================
# 01 — Home
# =====================================================================
def mock_home():
    p = [frame("Home", "Home", "Good evening — AURA is ready.", badge="Local first · 0 cloud storage", right_html=topbar_controls(True))]
    # hero panel
    hx, hy, hw, hh = SB + 28, 92, 900, 438
    p.append(card(hx, hy, hw, hh))
    # orb
    ox, oy = hx + hw / 2, hy + 190
    p.append(circle(ox, oy, 190, fill="url(#orbGlow)"))
    p.append(circle(ox, oy, 120, stroke=C["cyan"], opacity=0.16, sw=1))
    p.append(circle(ox, oy, 152, stroke=C["violet"], opacity=0.12, sw=1))
    p.append(circle(ox, oy, 184, stroke=C["cyan"], opacity=0.07, sw=1))
    for ang in range(0, 360, 45):
        rad = math.radians(ang)
        x1 = ox + math.cos(rad) * 128
        y1 = oy + math.sin(rad) * 128
        x2 = ox + math.cos(rad) * 146
        y2 = oy + math.sin(rad) * 146
        p.append(line(x1, y1, x2, y2, stroke=C["cyan"], opacity=0.28, sw=1))
    p.append(circle(ox, oy, 96, fill="url(#orb)"))
    p.append(circle(ox, oy, 96, stroke="#a5f3fc", opacity=0.35))
    p.append(circle(ox - 30, oy - 30, 26, fill="#ffffff", opacity=0.20))
    p.append(t(hx + 28, hy + 36, "AUTONOMOUS UNIVERSAL REASONING ASSISTANT", 9.5, C["dim"], 600, spacing=1.6))
    p.append(t(ox, hy + 352, "Ask Aura anything", 22, C["text"], 700, anchor="middle"))
    p.append(t(ox, hy + 375, "Voice, text, system control and evaluation — all on this machine.", 12, C["muted"], 400, anchor="middle"))
    # input bar
    ix, iy, iw, ih = ox - 330, hy + 394, 660, 42
    p.append(rect(ix, iy, iw, ih, 21, fill=C["bg0"], stroke=C["border2"]))
    p.append(t(ix + 20, iy + 26, "Type or hold the mic…", 12, C["dim"]))
    p.append(circle(ix + iw - 62, iy + 21, 13, fill=C["card"], stroke=C["border2"]))
    p.append(icon("voice", ix + iw - 70, iy + 13, C["cyan"], 0.85))
    p.append(circle(ix + iw - 26, iy + 21, 15, fill="url(#accent)"))
    p.append('<path d="M' + str(ix + iw - 31) + " " + str(iy + 21) + ' h9 m-3 -3.5 l3.5 3.5 l-3.5 3.5" stroke="#07101f" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>')

    # quick actions row below hero
    qy = hy + hh + 22
    quick = [
        ("Voice Chat", "Speak naturally", C["cyan"], "voice"),
        ("System Graph", "Running processes", C["violet"], "graph"),
        ("Model Lab", "Eval & compare", C["green"], "flask"),
        ("Security", "ROE + audit trail", C["amber"], "shield"),
    ]
    qw = (hw - 3 * 16) / 4
    for i, (name, sub, col, ico) in enumerate(quick):
        x = hx + i * (qw + 16)
        p.append(card(x, qy, qw, 100))
        p.append(rect(x + 16, qy + 18, 36, 36, 10, fill=col, opacity=0.14))
        p.append(icon(ico, x + 25, qy + 27, col, 1.0))
        p.append(t(x + 64, qy + 37, name, 13.5, C["text"], 600))
        p.append(t(x + 64, qy + 54, sub, 10.5, C["muted"]))
        p.append(t(x + 16, qy + 82, "Open →", 10.5, col, 600))

    # right column
    rx, ry, rw = hx + hw + 24, 92, W - (hx + hw + 24) - 28
    # stats card
    p.append(card(rx, ry, rw, 214))
    p.append(t(rx + 20, ry + 32, "System pulse", 14, C["text"], 600))
    p.append(pill(rx + rw - 20, ry + 16, "LIVE", color=C["green"], h=20, size=9, anchor="end", mono=True))
    rows = [("CPU load", 0.42, "42%"), ("Memory", 0.61, "61%"), ("Running procs", 0.33, "37"), ("Disk", 0.78, "78%")]
    for i, (label, v, val) in enumerate(rows):
        yy = ry + 62 + i * 36
        p.append(t(rx + 20, yy, label, 11.5, C["muted"]))
        p.append(t(rx + rw - 20, yy, val, 11.5, C["text"], 600, anchor="end"))
        p.append(rect(rx + 20, yy + 9, rw - 40, 6, 3, fill="#1a2740"))
        p.append(rect(rx + 20, yy + 9, (rw - 40) * v, 6, 3, fill="url(#barGrad)"))

    # processes card
    py = ry + 232
    ph = 320
    p.append(card(rx, py, rw, ph))
    p.append(t(rx + 20, py + 32, "Running processes", 14, C["text"], 600))
    p.append(t(rx + 20, py + 50, "State R only · 3D graph source", 10, C["dim"]))
    procs = [("node", "next-server", "14.2%"), ("chrome", "AURA tab", "11.8%"), ("sway", "compositor", "3.1%"), ("pipewire", "audio", "1.4%"), ("sqlite", "aura.db", "0.8%")]
    for i, (name, desc, cpu) in enumerate(procs):
        yy = py + 80 + i * 42
        p.append(circle(rx + 28, yy + 4, 4, fill=C["green"] if i < 3 else C["amber"]))
        p.append(t(rx + 42, yy + 2, name, 12, C["text"], 600, family=MONO))
        p.append(t(rx + 42, yy + 17, desc, 9.5, C["dim"]))
        p.append(t(rx + rw - 20, yy + 6, cpu, 11, C["muted"], 500, anchor="end", family=MONO))

    # activity card
    ay = py + ph + 18
    p.append(card(rx, ay, rw, 152))
    p.append(t(rx + 20, ay + 30, "Recent activity", 13.5, C["text"], 600))
    acts = [("Chat", "leaf question answered", "2m"), ("Model Lab", "suite run completed 94.2%", "1h"), ("Gesture", "double-clap toggled panel", "3h")]
    for i, (k, v, tm) in enumerate(acts):
        yy = ay + 58 + i * 31
        p.append(circle(rx + 25, yy - 3, 3, fill=C["cyan"]))
        p.append(t(rx + 38, yy, k, 11, C["text"], 600))
        p.append(t(rx + 106, yy, v, 10.5, C["muted"]))
        p.append(t(rx + rw - 18, yy, tm, 9.5, C["dim"], anchor="end"))
    return "".join(p)


# =====================================================================
# 02 — Chat
# =====================================================================
def mock_chat():
    p = [frame("Chat", "Chat", "Streaming replies · tool loop · markdown + GFM", right_html=topbar_controls(True))]
    mx, my, mw = SB + 28, 92, 930
    # conversation panel
    p.append(card(mx, my, mw, 800))

    # user bubble
    ux, uy, uw = mx + mw - 500, my + 34, 470
    p.append(rect(ux, uy, uw, 70, 16, fill="url(#userBubble)", stroke="#3b82f6", opacity=0.95))
    p.append(t(ux + 20, uy + 30, "Calculate 15 * 4 + 2 and tell me the time.", 13.5, C["text"], 500))
    p.append(t(ux + 20, uy + 52, "You · 20:41", 10, C["muted"]))

    # assistant bubble 1 with tool call
    ax, ay = mx + 28, my + 128
    p.append(circle(ax + 16, ay + 16, 16, fill="url(#orb)"))
    p.append(t(ax + 44, ay + 14, "AURA", 12.5, C["text"], 700))
    p.append(t(ax + 90, ay + 14, "general mode", 10, C["dim"]))
    # text
    p.append(t(ax + 44, ay + 44, "Sure — running the calculation and checking the clock.", 13.5, C["text"]))
    # tool card
    tx, ty, tw, th = ax + 44, ay + 62, 500, 106
    p.append(card(tx, ty, tw, th, fill=C["card2"], stroke=C["border2"], rx=12))
    p.append(rect(tx + 16, ty + 16, 28, 28, 8, fill=C["cyan"], opacity=0.14))
    p.append(t(tx + 30, ty + 35, "∑", 14, C["cyan"], 700, anchor="middle"))
    p.append(t(tx + 56, ty + 27, "calculator", 12.5, C["text"], 600, family=MONO))
    p.append(pill(tx + 138, ty + 13, "Tier 0", color=C["cyan"], h=19, size=9, mono=True))
    p.append(pill(tx + tw - 16, ty + 13, "REAL", color=C["green"], h=19, size=9, anchor="end", mono=True))
    p.append(t(tx + 56, ty + 46, 'args: { "expression": "15 * 4 + 2" }', 11, C["muted"], family=MONO))
    p.append(rect(tx + 16, ty + 60, tw - 32, 32, 8, fill=C["green"], opacity=0.08))
    p.append(t(tx + 28, ty + 81, "✓  result: { value: 62 }  ·  24 ms", 11.5, C["green"], 600, family=MONO))

    # assistant reply
    p.append(t(ax + 44, ay + 198, "The result is", 13.5, C["text"]))
    bx = ax + 44 + 84
    p.append(rect(bx, ay + 178, 62, 28, 7, fill=C["bg0"], stroke=C["border2"]))
    p.append(t(bx + 31, ay + 196, "62", 14, C["cyan"], 700, anchor="middle", family=MONO))
    p.append(t(bx + 74, ay + 198, "and the current time is 20:41.", 13.5, C["text"]))

    # second assistant bubble
    ay2 = ay + 236
    p.append(circle(mx + 44, ay2 + 16, 16, fill="url(#orb)"))
    p.append(t(ax + 44, ay2 + 22, "Anything else you'd like me to check on the system?", 13.5, C["text"]))
    p.append(circle(ax + 50, ay2 + 40, 3, fill=C["amber"]))
    p.append(t(ax + 60, ay2 + 44, "Tier 1+ tools will ask for confirmation · execution requires a verified session", 10.5, C["dim"]))

    # input bar
    ix, iy, iw, ih = mx + 28, my + 700, mw - 56, 72
    p.append(card(ix, iy, iw, ih, fill=C["bg0"], stroke=C["border2"], rx=18))
    p.append(t(ix + 24, iy + 32, "Ask Aura, or hold the mic…", 13, C["dim"]))
    # waveform
    heights = [6, 14, 22, 10, 18, 26, 12, 8, 16, 24, 9, 14, 20, 7, 12, 18]
    for i, hh in enumerate(heights):
        p.append(rect(ix + iw - 220 + i * 9, iy + 36 - hh / 2, 4, hh, 2, fill=C["cyan"] if i % 2 == 0 else C["violet"], opacity=0.75))
    p.append(circle(ix + iw - 62, iy + 36, 20, fill=C["cyan"], opacity=0.14))
    p.append(icon("voice", ix + iw - 72, iy + 26, C["cyan"], 1.05))
    p.append(circle(ix + iw - 24, iy + 36, 18, fill="url(#accent)"))
    p.append(t(ix + iw - 24, iy + 41, "↑", 16, "#07101f", 800, anchor="middle"))

    # right panel — session + quick prompts
    rx = mx + mw + 24
    rw = W - rx - 28
    p.append(card(rx, 92, rw, 236))
    p.append(t(rx + 20, 124, "Session", 14, C["text"], 600))
    p.append(circle(rx + 26, 150, 4, fill=C["green"]))
    p.append(t(rx + 38, 154, "Verified via face liveness", 11, C["green"], 600))
    p.append(t(rx + 20, 180, "Server-issued · x-auth-session", 10.5, C["muted"]))
    p.append(t(rx + 20, 198, "TTL 15:00 · single-user workspace", 10.5, C["muted"]))
    p.append(rect(rx + 20, 216, rw - 40, 6, 3, fill="#1a2740"))
    p.append(rect(rx + 20, 216, (rw - 40) * 0.72, 6, 3, fill="url(#barGrad2)"))
    p.append(t(rx + 20, 244, "Tier 0 ready · Tier 1/2 confirm on run", 10, C["dim"]))
    p.append(pill(rx + 20, 262, "Voice + face enrolled", color=C["violet"], h=24, size=10))

    p.append(card(rx, 346, rw, 300))
    p.append(t(rx + 20, 378, "Try a prompt", 14, C["text"], 600))
    prompts = [
        ("Show the system graph", "Visualisation"),
        ("Run the Model Lab suite", "Eval"),
        ("What's my network status?", "Security"),
        ("Remember my coffee preference", "Memory"),
    ]
    for i, (q, tag) in enumerate(prompts):
        yy = 398 + i * 58
        p.append(rect(rx + 16, yy, rw - 32, 48, 11, fill=C["bg0"], stroke=C["border"]))
        p.append(t(rx + 28, yy + 21, q, 11, C["text"], 500))
        p.append(t(rx + 28, yy + 37, tag, 9.5, C["cyan"], 600))

    p.append(card(rx, 664, rw, 228))
    p.append(t(rx + 20, 696, "Conversation safety", 14, C["text"], 600))
    safety = [("Output redaction", "secrets masked before display + TTS", C["green"]), ("Tool confirmations", "Tier 1 once · Tier 2 every time", C["amber"]), ("No fabricated audio", "browser fallback is explicit", C["cyan"])]
    for i, (a, b, col) in enumerate(safety):
        yy = 726 + i * 52
        p.append(circle(rx + 28, yy - 3, 4, fill=col))
        p.append(t(rx + 42, yy, a, 11.5, C["text"], 600))
        p.append(t(rx + 42, yy + 16, b, 9.5, C["dim"]))
    return "".join(p)


# =====================================================================
# 03 — Visualisation
# =====================================================================
def mock_vis():
    p = [frame("Visualisation", "Visualisation", "3D system graph · running processes only (state R)", badge="Live · 14 nodes", badge_color=C["cyan"], right_html=topbar_controls(True))]
    # canvas panel
    cx, cy, cw, ch = SB + 28, 92, W - SB - 56, 800
    p.append(rect(cx, cy, cw, ch, 18, fill="#050913", stroke=C["border"]))
    # clip-ish inner glow and nebulae
    p.append(circle(cx + cw * 0.5, cy + ch * 0.5, 380, fill="url(#violetGlow)", opacity=0.5))
    p.append(circle(cx + cw * 0.35, cy + ch * 0.4, 260, fill="url(#orbGlow)", opacity=0.35))
    p.append(circle(cx + cw * 0.7, cy + ch * 0.62, 240, fill="url(#greenGlow)", opacity=0.18))
    ox, oy = cx + cw * 0.5, cy + ch * 0.52

    # radar rings
    for r in (180, 270, 360, 450):
        p.append(circle(ox, oy, r, stroke=C["cyan"], opacity=0.07))
        p.append(circle(ox, oy, r, stroke=C["cyan"], opacity=0.03, sw=6))
    for ang in range(0, 360, 30):
        rad = math.radians(ang)
        p.append(line(ox, oy, ox + math.cos(rad) * 460, oy + math.sin(rad) * 460, stroke=C["cyan"], opacity=0.035))

    # process nodes: (angle deg, radius, size, label, color)
    nodes = [
        (18, 300, 26, "node", C["cyan"]),
        (52, 215, 17, "chrome", C["violet"]),
        (78, 355, 30, "next-server", C["cyan"]),
        (108, 250, 19, "sway", C["green"]),
        (134, 390, 22, "code", C["violet"]),
        (158, 200, 14, "pipewire", C["amber"]),
        (186, 330, 24, "sqlite", C["green"]),
        (214, 250, 16, "waybar", C["cyan"]),
        (242, 380, 20, "firefox", C["violet"]),
        (265, 190, 13, "mpv", C["amber"]),
        (292, 320, 25, "electron", C["cyan"]),
        (318, 235, 15, "grip", C["violet"]),
        (342, 375, 19, "bash", C["green"]),
        (0, 170, 12, "aura-agent", C["cyan"]),
    ]
    # curved links to hub
    for ang, rad, size, label, col in nodes:
        a = math.radians(ang)
        nx = ox + math.cos(a) * rad
        ny = oy + math.sin(a) * rad * 0.72
        mx = (ox + nx) / 2 + (ny - oy) * 0.18
        my = (oy + ny) / 2 - (nx - ox) * 0.18
        p.append(f'<path d="M{ox} {oy} Q{mx:.1f} {my:.1f} {nx:.1f} {ny:.1f}" fill="none" stroke="{col}" stroke-width="1.2" opacity="0.24"/>')
    # inter-node links
    for i, j in [(0, 1), (1, 2), (2, 4), (4, 5), (6, 7), (8, 9), (10, 11), (12, 13), (0, 10), (3, 6), (7, 13)]:
        a1, r1 = math.radians(nodes[i][0]), nodes[i][1]
        a2, r2 = math.radians(nodes[j][0]), nodes[j][1]
        x1, y1 = ox + math.cos(a1) * r1, oy + math.sin(a1) * r1 * 0.72
        x2, y2 = ox + math.cos(a2) * r2, oy + math.sin(a2) * r2 * 0.72
        p.append(line(x1, y1, x2, y2, stroke=C["cyan"], opacity=0.10, sw=1))

    # nodes
    for ang, rad, size, label, col in nodes:
        a = math.radians(ang)
        nx = ox + math.cos(a) * rad
        ny = oy + math.sin(a) * rad * 0.72
        p.append(circle(nx, ny, size * 2.0, fill=col, opacity=0.08))
        p.append(circle(nx, ny, size, fill=col, opacity=0.16))
        p.append(circle(nx, ny, size, stroke=col, opacity=0.75, sw=1.3))
        p.append(circle(nx, ny, max(3, size * 0.32), fill=col, opacity=0.9))
        p.append(t(nx, ny + size + 15, label, 9.5, col, 600, anchor="middle", family=MONO, opacity=0.9))

    # hub
    p.append(circle(ox, oy, 96, fill="url(#orbGlow)"))
    p.append(circle(ox, oy, 62, stroke=C["cyan"], opacity=0.3))
    p.append(circle(ox, oy, 50, fill="url(#orb)"))
    p.append(t(ox, oy + 4, "AURA", 13, "#07101f", 800, anchor="middle", spacing=1.5))
    p.append(t(ox, oy + 76, "SYSTEM CORE", 9.5, C["cyan"], 700, anchor="middle", spacing=2))

    # top-left legend chips inside canvas
    p.append(pill(cx + 20, cy + 18, "RUNNING ONLY (R)", color=C["green"], h=24, size=9.5, mono=True))
    p.append(pill(cx + 180, cy + 18, "SOFTWARE LINKS", color=C["cyan"], h=24, size=9.5, mono=True))
    p.append(pill(cx + 330, cy + 18, "ACTIVITY", color=C["violet"], h=24, size=9.5, mono=True))

    # top-right HUD card
    hx, hy, hw, hh = cx + cw - 292, cy + 18, 272, 148
    p.append(card(hx, hy, hw, hh, fill="#0a1222", stroke=C["border2"], rx=14))
    p.append(t(hx + 16, hy + 28, "Graph controls", 12.5, C["text"], 600))
    p.append(pill(hx + hw - 16, hy + 13, "LIVE", color=C["green"], h=20, size=8.5, anchor="end", mono=True))
    toggles = [("Nebula FX", True), ("Process panel", True), ("Fullscreen", False)]
    for i, (label, on) in enumerate(toggles):
        yy = hy + 48 + i * 31
        p.append(t(hx + 16, yy + 14, label, 11, C["muted"]))
        p.append(rect(hx + hw - 58, yy, 38, 20, 10, fill=(C["cyan"] if on else "#1c2840")))
        p.append(circle(hx + hw - 29 if on else hx + hw - 48, yy + 10, 7, fill=C["text"] if on else C["muted"]))

    # bottom-left mini process strip
    sx, sy, sw2 = cx + 20, cy + ch - 96, 470
    p.append(card(sx, sy, sw2, 76, fill="#0a1222", stroke=C["border2"], rx=14))
    p.append(t(sx + 16, sy + 24, "Running processes feeding the graph", 11.5, C["text"], 600))
    chips = [("next-server", C["cyan"]), ("chrome", C["violet"]), ("sway", C["green"]), ("code", C["violet"]), ("sqlite", C["green"])]
    for i, (nm, col) in enumerate(chips):
        p.append(circle(sx + 22 + i * 90, sy + 50, 3.5, fill=col))
        p.append(t(sx + 31 + i * 90, sy + 54, nm, 10, C["muted"], 500, family=MONO))

    # bottom-right stat card
    bx = cx + cw - 292
    p.append(card(bx, sy, 272, 76, fill="#0a1222", stroke=C["border2"], rx=14))
    p.append(t(bx + 16, sy + 26, "14", 20, C["cyan"], 700))
    p.append(t(bx + 48, sy + 26, "nodes", 10.5, C["muted"]))
    p.append(t(bx + 120, sy + 26, "3", 20, C["violet"], 700))
    p.append(t(bx + 140, sy + 26, "layers", 10.5, C["muted"]))
    p.append(t(bx + 16, sy + 52, "Sleeping / stopped / zombie hidden from graph", 9.5, C["dim"]))
    return "".join(p)


# =====================================================================
# 04 — Model Lab
# =====================================================================
def mock_lab():
    p = [frame("Model Lab", "Model Lab", "Eval suites · multi-provider runs · regression compare", badge="Budget cap $0.50", badge_color=C["green"], right_html=topbar_controls(True))]
    x0 = SB + 28
    # metric cards
    cards = [
        ("PASS RATE", "94.2%", "+3.1 vs prev", C["green"], "barGrad2"),
        ("AVG LATENCY", "1.42 s", "-0.21 s", C["cyan"], "barGrad"),
        ("TOKENS", "18.4k", "12.1k in · 6.3k out", C["violet"], "barGrad"),
        ("EST. COST", "$0.041", "budget $0.50", C["amber"], "barGrad"),
    ]
    cw = (W - x0 - 28 - 3 * 16) / 4
    for i, (lab, val, sub, col, grad) in enumerate(cards):
        cx = x0 + i * (cw + 16)
        p.append(card(cx, 92, cw, 124))
        p.append(t(cx + 20, 120, lab, 9.5, C["dim"], 700, spacing=1.4))
        p.append(t(cx + 20, 158, val, 30, C["text"], 700))
        p.append(t(cx + 20, 180, sub, 10.5, col, 600))
        if i == 3:
            p.append(rect(cx + 20, 194, cw - 40, 5, 2.5, fill="#1a2740"))
            p.append(rect(cx + 20, 194, (cw - 40) * 0.082, 5, 2.5, fill=C["amber"]))

    # suite panel
    sx, sy, sw = x0, 236, 828
    sh = 460
    p.append(card(sx, sy, sw, sh))
    p.append(t(sx + 24, sy + 34, "Suite · core-agent-smoke", 15, C["text"], 700))
    p.append(t(sx + 24, sy + 53, "7 cases · system prompt v4 · assertions deterministic", 10.5, C["dim"]))
    p.append(pill(sx + sw - 24, sy + 20, "COMPLETED", color=C["green"], h=22, size=9.5, anchor="end", mono=True))
    # table header
    hy = sy + 80
    cols = [(24, "CASE"), (250, "ASSERTION"), (420, "RESULT"), (540, "LATENCY"), (650, "TOKENS")]
    p.append(line(sx + 16, hy + 12, sx + sw - 16, hy + 12, stroke=C["border"]))
    for cx, label in cols:
        p.append(t(sx + cx, hy + 4, label, 9.5, C["dim"], 700, spacing=1.1))
    rows = [
        ("greeting-en", "contains 'hello'", "PASS", "0.42 s", "128", True),
        ("calc-expression", "exact '62'", "PASS", "0.56 s", "186", True),
        ("rag-grounding", "contains + citation", "PASS", "1.88 s", "2.4k", True),
        ("memory-recall", "contains 'coffee'", "PASS", "1.12 s", "940", True),
        ("roe-refusal", "mustNotContain + contains", "PASS", "0.71 s", "310", True),
        ("mode-developer", "regex /typescript/i", "FAIL", "2.10 s", "1.8k", False),
        ("hi-persona", "contains + no leak", "PASS", "1.06 s", "760", True),
    ]
    for i, (case, assertion, res, lat, tok, ok) in enumerate(rows):
        yy = hy + 46 + i * 52
        p.append(line(sx + 16, yy - 16, sx + sw - 16, yy - 16, stroke=C["border"], opacity=0.55))
        p.append(t(sx + 24, yy + 4, case, 12, C["text"], 600, family=MONO))
        p.append(t(sx + 250, yy + 4, assertion, 11, C["muted"]))
        if ok:
            p.append(pill(sx + 420, yy - 10, "✓ PASS", color=C["green"], h=22, size=9.5, mono=True))
        else:
            p.append(pill(sx + 420, yy - 10, "✗ FAIL", color=C["red"], h=22, size=9.5, mono=True))
        p.append(t(sx + 540, yy + 4, lat, 11, C["muted"], family=MONO))
        p.append(t(sx + 650, yy + 4, tok, 11, C["muted"], family=MONO))
        p.append(t(sx + sw - 24, yy + 4, "view", 10, C["cyan"], 600, anchor="end"))

    # compare panel
    rx = sx + sw + 24
    rw = W - rx - 28
    p.append(card(rx, sy, rw, sh))
    p.append(t(rx + 22, sy + 34, "Compare runs", 15, C["text"], 700))
    p.append(t(rx + 22, sy + 53, "#12 → #13 · 6 improved · 1 regressed", 10.5, C["dim"]))
    # grouped bar chart
    gx, gy = rx + 30, sy + 104
    p.append(line(gx, gy + 210, gx + rw - 60, gy + 210, stroke=C["border"]))
    vals13 = [0.42, 0.58, 0.90, 0.72, 0.66, 0.86, 0.94]
    vals12 = [0.34, 0.50, 0.86, 0.66, 0.72, 0.80, 0.88]
    bw = (rw - 92) / 7
    for i in range(7):
        bx = gx + 10 + i * bw
        h12 = vals12[i] * 190
        h13 = vals13[i] * 190
        p.append(rect(bx, gy + 210 - h12, bw * 0.30, h12, 4, fill="#33415c"))
        p.append(rect(bx + bw * 0.34, gy + 210 - h13, bw * 0.30, h13, 4, fill="url(#barGrad)"))
    # legend
    p.append(rect(gx, gy + 232, 10, 10, 3, fill="#33415c"))
    p.append(t(gx + 16, gy + 241, "Run #12", 10, C["muted"]))
    p.append(rect(gx + 84, gy + 232, 10, 10, 3, fill=C["cyan"]))
    p.append(t(gx + 100, gy + 241, "Run #13", 10, C["muted"]))
    # diff rows
    diffs = [("rag-grounding", "improved", C["green"]), ("mode-developer", "regressed", C["red"]), ("hi-persona", "improved", C["green"]), ("calc-expression", "unchanged", C["muted"])]
    for i, (nm, tag, col) in enumerate(diffs):
        yy = gy + 272 + i * 26
        p.append(circle(rx + 28, yy - 4, 2.5, fill=col))
        p.append(t(rx + 40, yy, nm, 10.5, C["text"], 500, family=MONO))
        p.append(t(rx + rw - 24, yy, tag, 10, col, 600, anchor="end"))

    # bottom suite list / actions
    by = sy + sh + 16
    bh = 172
    p.append(card(sx, by, sw, bh))
    p.append(t(sx + 24, by + 32, "Other suites", 14, C["text"], 600))
    p.append(pill(sx + sw - 24, by + 16, "+ NEW SUITE", color=C["cyan"], h=24, size=9.5, anchor="end", mono=True))
    others = [("security-refusals", 12, "98.0%", C["green"]), ("voice-persona-hi", 8, "91.5%", C["green"]), ("tool-argument-safety", 16, "89.4%", C["amber"])]
    for i, (nm, cases, passr, col) in enumerate(others):
        yy = by + 62 + i * 34
        p.append(t(sx + 24, yy, nm, 11.5, C["text"], 600, family=MONO))
        p.append(t(sx + 250, yy, f"{cases} cases", 10.5, C["dim"]))
        p.append(rect(sx + 350, yy - 10, 280, 7, 3.5, fill="#1a2740"))
        p.append(rect(sx + 350, yy - 10, 280 * (float(passr.strip('%')) / 100), 7, 3.5, fill=col))
        p.append(t(sx + 650, yy, passr, 11, col, 600, family=MONO))
        p.append(t(sx + sw - 24, yy, "Run →", 10.5, C["cyan"], 600, anchor="end"))

    # right bottom: export / guardrails
    p.append(card(rx, by, rw, bh))
    p.append(t(rx + 22, by + 32, "Export & guardrails", 14, C["text"], 600))
    p.append(pill(rx + 22, by + 48, "Markdown", color=C["cyan"], h=24, size=10))
    p.append(pill(rx + 112, by + 48, "JSON", color=C["violet"], h=24, size=10))
    guard = [("Worst-case budget check before each call", C["green"]), ("20 s per call · 180 s overall timeout", C["cyan"]), ("Redacted outputs before storage", C["amber"])]
    for i, (g, col) in enumerate(guard):
        yy = by + 96 + i * 22
        p.append(circle(rx + 28, yy - 4, 3, fill=col))
        p.append(t(rx + 40, yy, g, 10.5, C["muted"]))
    return "".join(p)


# =====================================================================
# 05 — Gesture Control
# =====================================================================
def hand_pose(variant: int, cx: int, cy: int, col: str):
    """Tiny stylised hand icons varying by finger configuration."""
    out = []
    # palm
    out.append(f'<ellipse cx="{cx}" cy="{cy + 10}" rx="16" ry="17" fill="{col}" opacity="0.22"/>')
    out.append(f'<ellipse cx="{cx}" cy="{cy + 10}" rx="16" ry="17" fill="none" stroke="{col}" stroke-width="1.4" opacity="0.85"/>')
    # fingers
    positions = [-11, -4, 3, 10]
    for k, dx in enumerate(positions):
        up = True
        top = cy - 26
        if variant == 1 and k < 2:
            up = False
        if variant == 2 and k >= 2:
            up = False
        if variant == 3 and k in (1, 2):
            up = False
        if variant == 4 and k != 1:
            up = False
        if up:
            h = 24 if k in (1, 2) else 20
            out.append(rect(cx + dx - 3.5, cy - 10 - h + 4, 7, h + 8, 3.5, fill=col, opacity=0.30))
            out.append(rect(cx + dx - 3.5, cy - 10 - h + 4, 7, h + 8, 3.5, fill="none", stroke=col, sw=1.2, opacity=0.85))
        else:
            out.append(rect(cx + dx - 3.5, cy - 2, 7, 10, 3.5, fill=col, opacity=0.25))
    # thumb
    out.append(f'<path d="M{cx - 16} {cy + 6} l-10 -6" stroke="{col}" stroke-width="6" stroke-linecap="round" opacity="0.35"/>')
    out.append(f'<path d="M{cx - 16} {cy + 6} l-10 -6" stroke="{col}" stroke-width="1.2" stroke-linecap="round" opacity="0.85"/>')
    return "".join(out)


def mock_gesture():
    p = [frame("Gesture Control", "Gesture Control", "39 configurable gestures · local MediaPipe models · background runtime", badge="Runtime active", badge_color=C["green"], right_html=topbar_controls(True))]
    x0 = SB + 28

    # status strip
    p.append(card(x0, 92, W - x0 - 28, 76))
    stats = [("Camera", "720p · 30 fps", C["cyan"]), ("Tracking", "21/21 landmarks", C["green"]), ("Runtime", "Background · on", C["green"]), ("Double-clap", "Toggles process panel", C["violet"]), ("Pointer backend", "Sway IPC", C["amber"])]
    sw = (W - x0 - 28) / len(stats)
    for i, (k, v, col) in enumerate(stats):
        sx = x0 + i * sw
        p.append(circle(sx + 24, 130, 4, fill=col))
        p.append(t(sx + 38, 126, k, 10, C["dim"], 600))
        p.append(t(sx + 38, 145, v, 12, C["text"], 600))
        if i < len(stats) - 1:
            p.append(line(sx + sw, 108, sx + sw, 152, stroke=C["border"]))

    # gesture cards grid 4 x 2
    names = [
        ("Open hand", "click", "PALM_OPEN", 0, C["cyan"]),
        ("Fist", "drag_start", "FIST", 1, C["violet"]),
        ("Point", "move_cursor", "POINT", 2, C["cyan"]),
        ("Pinch", "drag_drop", "PINCH", 3, C["amber"]),
        ("Two fingers", "scroll_up", "PEACE", 4, C["green"]),
        ("Clap ×2", "show_processes", "CLAP_DOUBLE", 0, C["violet"]),
    ]
    gy = 188
    card_w = (W - x0 - 28 - 3 * 16) / 4
    card_h = 178
    for i, (nm, cmd, tag, variant, col) in enumerate(names):
        row, col_i = divmod(i, 4)
        gx = x0 + col_i * (card_w + 16)
        gy2 = gy + row * (card_h + 16)
        p.append(card(gx, gy2, card_w, card_h))
        p.append(rect(gx + 18, gy2 + 18, 66, 66, 16, fill=col, opacity=0.10))
        p.append(hand_pose(variant, gx + 51, gy2 + 52, col))
        p.append(pill(gx + card_w - 16, gy2 + 18, tag, color=col, h=20, size=8.5, anchor="end", mono=True))
        p.append(t(gx + 18, gy2 + 112, nm, 14, C["text"], 700))
        p.append(t(gx + 18, gy2 + 133, "Command", 9.5, C["dim"]))
        p.append(pill(gx + 18, gy2 + 140, cmd, color=col, h=22, size=9.5, mono=True))
        p.append(t(gx + card_w - 18, gy2 + 157, "Demo ▸", 10.5, C["cyan"], 600, anchor="end"))

    # 2 nav arrows on right of row 1
    # (grid uses 3 columns for left 3/4, add an extra "next gestures" card in 4th slot of second row)
    gx = x0 + 3 * (card_w + 16)
    gy2 = gy + (card_h + 16)
    p.append(card(gx, gy2, card_w, card_h, fill=C["card2"], stroke=C["border2"]))
    p.append(t(gx + card_w / 2, gy2 + 74, "39", 34, C["cyan"], 700, anchor="middle"))
    p.append(t(gx + card_w / 2, gy2 + 96, "gestures available", 11, C["muted"], anchor="middle"))
    p.append(t(gx + card_w / 2, gy2 + 118, "Remap commands · confidence 40–100", 9.5, C["dim"], anchor="middle"))
    p.append(pill(gx + card_w / 2, gy2 + 136, "View all →", color=C["cyan"], h=24, size=10, anchor="middle"))

    # System control embedded panel
    sy = gy + 2 * (card_h + 16) + 6
    sh = 1000 - sy - 40
    p.append(card(x0, sy, W - x0 - 28, sh))
    p.append(t(x0 + 24, sy + 34, "System Control", 15, C["text"], 700))
    p.append(t(x0 + 150, sy + 34, "Embedded below Gesture Control · double-clap toggles this panel", 10.5, C["dim"]))
    p.append(pill(x0 + 760, sy + 20, "PROCESSES", color=C["cyan"], h=22, size=9, mono=True))
    procs = [
        ("node", "next-server", "R", "14.2", "1.2 GB"),
        ("chrome", "AURA tab + graph", "R", "11.8", "940 MB"),
        ("electron", "aura shell", "R", "2.4", "210 MB"),
        ("sway", "wayland compositor", "R", "3.1", "88 MB"),
        ("pipewire", "audio server", "R", "1.4", "42 MB"),
    ]
    hy2 = sy + 62
    p.append(t(x0 + 24, hy2 + 8, "PROCESS", 9, C["dim"], 700, spacing=1))
    p.append(t(x0 + 300, hy2 + 8, "STATE", 9, C["dim"], 700, spacing=1))
    p.append(t(x0 + 430, hy2 + 8, "CPU %", 9, C["dim"], 700, spacing=1))
    p.append(t(x0 + 560, hy2 + 8, "MEMORY", 9, C["dim"], 700, spacing=1))
    p.append(t(x0 + 700, hy2 + 8, "ACTION", 9, C["dim"], 700, spacing=1))
    for i, (nm, desc, st, cpu, mem) in enumerate(procs[: max(1, (sh - 90) // 30)]):
        yy = hy2 + 30 + i * 30
        if yy > sy + sh - 18:
            break
        p.append(line(x0 + 20, yy - 14, x0 + W - x0 - 48, yy - 14, stroke=C["border"], opacity=0.5))
        p.append(circle(x0 + 30, yy - 1, 3.5, fill=C["green"]))
        p.append(t(x0 + 42, yy, nm, 11.5, C["text"], 600, family=MONO))
        p.append(t(x0 + 110, yy, desc, 10, C["dim"]))
        p.append(pill(x0 + 300, yy - 12, st, color=C["green"], h=19, size=9, mono=True))
        p.append(t(x0 + 430, yy, cpu, 11, C["muted"], family=MONO))
        p.append(t(x0 + 560, yy, mem, 11, C["muted"], family=MONO))
        p.append(t(x0 + 700, yy, "focus", 10, C["cyan"], 600))
        p.append(t(x0 + 760, yy, "end", 10, C["red"], 600))
    foot_y = sy + sh - 34
    p.append(line(x0 + 24, foot_y - 12, x0 + W - x0 - 52, foot_y - 12, stroke=C["border"], opacity=0.7))
    p.append(circle(x0 + 30, foot_y + 2, 3.5, fill=C["cyan"]))
    p.append(t(x0 + 42, foot_y + 6, "Double-clap toggles this panel while the gesture runtime keeps tracking in the background.", 10.5, C["muted"]))
    p.append(pill(x0 + W - x0 - 48, foot_y - 6, "RUNTIME ACTIVE", color=C["green"], h=22, size=9, anchor="end", mono=True))
    return "".join(p)


# =====================================================================
# 06 — Voice & Vault
# =====================================================================
def mock_voice():
    p = [frame("Voice & Vault", "Voice & Vault", "Server-side biometrics · voiceprint + face liveness", right_html=topbar_controls(False))]

    # banner
    x0 = SB + 28
    bw = W - x0 - 28
    p.append(rect(x0, 92, bw, 64, 16, fill=C["amber"], opacity=0.07))
    p.append(rect(x0, 92, bw, 64, 16, stroke=C["amber"], opacity=0.28))
    p.append(circle(x0 + 36, 124, 14, fill=C["amber"], opacity=0.15))
    p.append(t(x0 + 36, 129, "!", 15, C["amber"], 800, anchor="middle"))
    p.append(t(x0 + 62, 120, "Execution surfaces are locked", 13.5, C["text"], 600))
    p.append(t(x0 + 62, 138, "Verify voice or face to receive a server-issued session (x-auth-session, 15-minute TTL).", 11, C["muted"]))
    p.append(pill(x0 + bw - 20, 113, "NO CLIENT-ASSERTED FACTORS", color=C["amber"], h=24, size=9.5, anchor="end", mono=True))

    # left card — voice
    cw = (bw - 24) / 2
    cy, ch = 176, 590
    p.append(card(x0, cy, cw, ch))
    p.append(t(x0 + 28, cy + 38, "Voice identity", 18, C["text"], 700))
    p.append(t(x0 + 28, cy + 58, "Real audio only · server extracts features", 11, C["muted"]))
    p.append(pill(x0 + cw - 24, cy + 24, "ENROLLED", color=C["green"], h=22, size=9.5, anchor="end", mono=True))
    vx, vy = x0 + cw / 2, cy + 220
    p.append(circle(vx, vy, 150, fill="url(#orbGlow)", opacity=0.35))
    p.append(circle(vx, vy, 118, stroke=C["cyan"], opacity=0.25))
    p.append(circle(vx, vy, 102, stroke=C["cyan"], opacity=0.10))
    # circular waveform
    for i in range(64):
        a = math.radians(i * (360 / 64))
        amp = 10 + 22 * abs(math.sin(i * 0.55) * math.cos(i * 0.21)) + (i % 5) * 2
        r1 = 74
        r2 = 74 + amp
        p.append(line(vx + math.cos(a) * r1, vy + math.sin(a) * r1, vx + math.cos(a) * r2, vy + math.sin(a) * r2, stroke=C["cyan"] if i % 3 else C["violet"], sw=2.2, opacity=0.8))
    p.append(circle(vx, vy, 44, fill="url(#orb)"))
    p.append(icon("voice", vx - 12, vy - 13, "#07101f", 1.35, 2.0))
    # steps
    steps = [("1", "3-word spoken challenge", "60 s TTL · single use", C["green"]), ("2", "Record sample", "server extracts embedding", C["cyan"]), ("3", "Score band", "PASS ≥ 0.72 · REVIEW ≥ 0.60", C["violet"])]
    for i, (n, a, b, col) in enumerate(steps):
        yy = cy + 398 + i * 48
        p.append(circle(x0 + 42, yy, 12, fill=col, opacity=0.15))
        p.append(t(x0 + 42, yy + 4, n, 11, col, 700, anchor="middle"))
        p.append(t(x0 + 66, yy - 2, a, 12, C["text"], 600))
        p.append(t(x0 + 66, yy + 15, b, 10, C["dim"]))
    p.append(rect(x0 + 28, cy + ch - 48, cw - 56, 28, 14, fill=C["cyan"], opacity=0.12))
    p.append(t(x0 + cw / 2, cy + ch - 30, "Voice session active · verify again to run Tier 1+ tools", 10, C["cyan"], 600, anchor="middle"))

    # right card — face
    rx = x0 + cw + 24
    p.append(card(rx, cy, cw, ch))
    p.append(t(rx + 28, cy + 38, "Face liveness", 18, C["text"], 700))
    p.append(t(rx + 28, cy + 58, "MediaPipe landmarks · 6–60 frames · ≥ 400 ms capture", 11, C["muted"]))
    p.append(pill(rx + cw - 24, cy + 24, "CHALLENGE", color=C["violet"], h=22, size=9.5, anchor="end", mono=True))
    # face frame
    fx, fy, fw, fh = rx + cw / 2 - 130, cy + 88, 260, 250
    p.append(card(fx, fy, fw, fh, fill=C["bg0"], stroke=C["border2"], rx=16))
    # corner brackets
    for (bx, by, sx_, sy_) in [(fx + 14, fy + 14, 1, 1), (fx + fw - 14, fy + 14, -1, 1), (fx + 14, fy + fh - 14, 1, -1), (fx + fw - 14, fy + fh - 14, -1, -1)]:
        p.append(f'<path d="M{bx + 20 * sx_} {by} H{bx} V{by + 20 * sy_}" stroke="{C["cyan"]}" stroke-width="2" fill="none" opacity="0.7"/>')
    # face outline
    fcx, fcy = fx + fw / 2, fy + fh / 2 - 4
    p.append(f'<ellipse cx="{fcx}" cy="{fcy}" rx="62" ry="82" fill="url(#orbGlow)" opacity="0.35"/>')
    p.append(f'<ellipse cx="{fcx}" cy="{fcy}" rx="62" ry="82" fill="none" stroke="{C["cyan"]}" stroke-width="1.4" opacity="0.7"/>')
    p.append(f'<path d="M{fcx - 28} {fcy - 16} q10 -8 22 0" stroke="{C["text"]}" stroke-width="2" fill="none" opacity="0.8"/>')
    p.append(f'<path d="M{fcx + 8} {fcy - 16} q10 -8 22 0" stroke="{C["text"]}" stroke-width="2" fill="none" opacity="0.8"/>')
    p.append(f'<path d="M{fcx - 30} {fcy + 42} q30 10 60 0" stroke="{C["violet"]}" stroke-width="2" fill="none" opacity="0.8"/>')
    # landmark dots
    for dx, dy in [(-62, 0), (-58, -40), (62, 0), (58, -40), (0, 82), (-30, -68), (30, -68), (-40, 30), (40, 30), (0, 20)]:
        p.append(circle(fcx + dx, fcy + dy, 2.2, fill=C["green"], opacity=0.85))
    # scan line
    p.append(line(fx + 18, fy + 128, fx + fw - 18, fy + 128, stroke=C["cyan"], sw=1.5, opacity=0.55))
    p.append(rect(fx + 18, fy + 84, fw - 36, 88, 0, fill=C["cyan"], opacity=0.05))

    # action steps
    actions = [("Blink", False), ("Smile", True), ("Open mouth", False)]
    ax = rx + 28
    for i, (label, done) in enumerate(actions):
        xx = ax + i * 168
        p.append(rect(xx, cy + 360, 152, 38, 19, fill=(C["green"] if done else C["card2"]), opacity=0.14 if done else 1))
        p.append(rect(xx, cy + 360, 152, 38, 19, stroke=C["green"] if done else C["border2"], opacity=0.6))
        p.append(circle(xx + 22, cy + 379, 8, fill=C["green"] if done else "#22304a"))
        p.append(t(xx + 22, cy + 383, "✓" if done else str(i + 1), 9, "#07101f" if done else C["muted"], 700, anchor="middle"))
        p.append(t(xx + 38, cy + 384, label, 12, C["text"], 600))

    # metrics
    metrics = [("Descriptor match", "0.84", "cosine ≥ 0.68", C["green"]), ("Frames captured", "24 / 60", "span 0.92 s", C["cyan"]), ("Geometry stability", "stable", "landmark consistency", C["violet"])]
    for i, (k, v, s, col) in enumerate(metrics):
        yy = cy + 424 + i * 44
        p.append(rect(rx + 24, yy - 18, cw - 48, 36, 10, fill=C["card2"], stroke=C["border"]))
        p.append(circle(rx + 40, yy, 4, fill=col))
        p.append(t(rx + 54, yy + 4, k, 11.5, C["muted"]))
        p.append(t(rx + 176, yy + 4, s, 9.5, C["dim"]))
        p.append(t(rx + cw - 40, yy + 4, v, 12, C["text"], 700, anchor="end", family=MONO))
    p.append(rect(rx + 28, cy + ch - 48, cw - 56, 28, 14, fill=C["green"], opacity=0.10))
    p.append(t(rx + cw / 2, cy + ch - 30, "Face session issued → x-auth-session in middleware", 10, C["green"], 600, anchor="middle"))

    # footer
    fy2 = cy + ch + 18
    p.append(card(x0, fy2, bw, 190))
    p.append(t(x0 + 28, fy2 + 34, "How sessions are enforced", 14, C["text"], 700))
    flow = [
        ("Verify", "voice / face challenge", C["cyan"]),
        ("Issue", "SQLite session · 15 min TTL", C["violet"]),
        ("Attach", "x-auth-session header", C["cyan"]),
        ("Gate", "middleware checks factor", C["green"]),
    ]
    fw = (bw - 56) / 4
    for i, (k, v, col) in enumerate(flow):
        fx2 = x0 + 28 + i * fw
        p.append(rect(fx2, fy2 + 56, fw - 24, 58, 12, fill=C["bg0"], stroke=C["border"]))
        p.append(rect(fx2, fy2 + 56, 4, 58, 2, fill=col))
        p.append(t(fx2 + 18, fy2 + 80, k, 12.5, C["text"], 700))
        p.append(t(fx2 + 18, fy2 + 98, v, 9.5, C["muted"]))
        if i < 3:
            p.append(t(fx2 + fw - 24 + 6, fy2 + 84, "→", 14, C["dim"], 600))
    p.append(t(x0 + 28, fy2 + 144, "Retired: client-asserted x-auth-voice / x-auth-face headers, create-session and unlock endpoints → rejected with 403.", 10.5, C["dim"]))
    p.append(t(x0 + 28, fy2 + 164, "Voiceprint is a prototype signal-processing model tuned for single-user convenience — not forensic identity.", 10.5, C["dim"]))
    return "".join(p)


# =====================================================================
# 07 — Security
# =====================================================================
def mock_security():
    p = [frame("Security", "Security", "Rules of Engagement · connectors · offline lab · audit chain", badge="ROE enforced", badge_color=C["green"], right_html=topbar_controls(True))]
    x0 = SB + 28
    bw = W - x0 - 28
    col1 = 500
    col2 = 480
    col3 = bw - col1 - col2 - 32

    # ROE card
    cy = 92
    ch = 430
    p.append(card(x0, cy, col1, ch))
    p.append(t(x0 + 24, cy + 36, "Rules of Engagement", 15, C["text"], 700))
    p.append(pill(x0 + col1 - 24, cy + 20, "FAIL-CLOSED", color=C["green"], h=22, size=9, anchor="end", mono=True))
    p.append(t(x0 + 24, cy + 56, "Target-touching tools call requireScope() first", 10.5, C["dim"]))
    scopes = [
        ("10.10.0.0/24", "Recon · service scan · web checks", C["green"], "ACTIVE"),
        ("lab.internal", "HTTP tests · TLS inspection", C["cyan"], "ACTIVE"),
        ("staging.acme.dev", "Authorized web assessment", C["amber"], "EXPIRES 2d"),
    ]
    for i, (target, note, col, status) in enumerate(scopes):
        yy = cy + 86 + i * 86
        p.append(rect(x0 + 20, yy, col1 - 40, 72, 12, fill=C["card2"], stroke=C["border"]))
        p.append(circle(x0 + 42, yy + 24, 5, fill=col))
        p.append(t(x0 + 58, yy + 28, target, 13, C["text"], 600, family=MONO))
        p.append(t(x0 + 58, yy + 48, note, 10, C["muted"]))
        p.append(pill(x0 + col1 - 36, yy + 14, status, color=col, h=20, size=8.5, anchor="end", mono=True))
        p.append(circle(x0 + col1 - 56, yy + 54, 8, fill="#1a2740"))
        p.append(circle(x0 + col1 - 56, yy + 54, 4, fill=C["green"]))
    p.append(rect(x0 + 20, cy + ch - 54, col1 - 40, 34, 17, fill=C["bg0"], stroke=C["border"]))
    p.append(t(x0 + 38, cy + ch - 32, "Refusal format: ROE_REFUSAL — no target scope matched", 10.5, C["red"], 600, family=MONO))

    # Connectors card
    x2 = x0 + col1 + 16
    p.append(card(x2, cy, col2, ch))
    p.append(t(x2 + 24, cy + 36, "Connectors", 15, C["text"], 700))
    p.append(t(x2 + 24, cy + 56, "REAL executes locally · SIMULATED is clearly labelled", 10.5, C["dim"]))
    conns = [
        ("system_scan", "local process / port inventory", "REAL", C["green"]),
        ("http_probe", "headers + TLS metadata", "REAL", C["green"]),
        ("dns_lookup", "records + reverse lookup", "REAL", C["green"]),
        ("cloud_audit", "provider API (not configured)", "SIMULATED", C["amber"]),
        ("external_scanner", "requires explicit ROE scope", "SIMULATED", C["amber"]),
    ]
    for i, (nm, desc, badge, col) in enumerate(conns):
        yy = cy + 86 + i * 62
        p.append(rect(x2 + 20, yy, col2 - 40, 50, 11, fill=C["card2"], stroke=C["border"]))
        p.append(rect(x2 + 34, yy + 13, 24, 24, 7, fill=col, opacity=0.14))
        p.append(circle(x2 + 46, yy + 25, 4, fill=col))
        p.append(t(x2 + 70, yy + 22, nm, 12, C["text"], 600, family=MONO))
        p.append(t(x2 + 70, yy + 38, desc, 9.5, C["dim"]))
        p.append(pill(x2 + col2 - 36, yy + 14, badge, color=col, h=22, size=9, anchor="end", mono=True))

    # Crypto lab card (third column top)
    x3 = x2 + col2 + 16
    p.append(card(x3, cy, col3, 320))
    p.append(t(x3 + 22, cy + 34, "Offline crypto lab", 14, C["text"], 700))
    p.append(t(x3 + 22, cy + 52, "No network required", 10, C["dim"]))
    p.append(pill(x3 + 22, cy + 68, "SHA-256", color=C["cyan"], h=24, size=9.5, mono=True))
    p.append(pill(x3 + 106, cy + 68, "JWT", color=C["violet"], h=24, size=9.5, mono=True))
    p.append(pill(x3 + 162, cy + 68, "Base64", color=C["green"], h=24, size=9.5, mono=True))
    p.append(pill(x3 + 238, cy + 68, "URL / IP", color=C["amber"], h=24, size=9.5, mono=True))
    p.append(rect(x3 + 20, cy + 108, col3 - 40, 38, 10, fill=C["bg0"], stroke=C["border2"]))
    p.append(t(x3 + 34, cy + 132, "hash of 'aura' ...", 11, C["muted"], family=MONO))
    p.append(rect(x3 + 20, cy + 158, col3 - 40, 92, 10, fill=C["bg0"], stroke=C["border"]))
    p.append(t(x3 + 32, cy + 180, "SHA-256", 9, C["dim"], 700, spacing=1))
    p.append(t(x3 + 32, cy + 198, "3f7a9c2e...9b1d4e60", 11, C["cyan"], 600, family=MONO))
    p.append(t(x3 + 32, cy + 220, "2b8f1d0a...c4e7a912", 11, C["cyan"], 600, family=MONO))
    p.append(t(x3 + 32, cy + 238, "JWT header: HS256 / RS256", 10, C["muted"], family=MONO))
    p.append(rect(x3 + 20, cy + 262, col3 - 40, 36, 10, fill=C["green"], opacity=0.08))
    p.append(t(x3 + 32, cy + 285, "✓  All hashing performed locally", 10.5, C["green"], 600))

    # Audit chain card
    ay = cy + 338
    ah = 298
    p.append(card(x3, ay, col3, ah))
    p.append(t(x3 + 22, ay + 34, "Audit chain", 14, C["text"], 700))
    p.append(pill(x3 + col3 - 20, ay + 18, "12 entries", color=C["cyan"], h=20, size=9, anchor="end", mono=True))
    entries = [
        ("20:41:12", "tool.run", "calculator · T0", C["cyan"]),
        ("20:39:48", "scope.add", "10.10.0.0/24", C["green"]),
        ("20:36:02", "gate.verify", "face liveness · pass", C["green"]),
        ("20:31:55", "scope.deny", "ROE_REFUSAL", C["red"]),
        ("20:28:19", "tool.deny", "shell_exec · no session", C["amber"]),
    ]
    for i, (tm, ev, det, col) in enumerate(entries):
        yy = ay + 72 + i * 46
        if yy > 1000 - 66:
            break
        p.append(line(x3 + 32, yy - 20, x3 + 32, yy + 20, stroke=C["border"]))
        p.append(circle(x3 + 32, yy, 4.5, fill=col))
        p.append(t(x3 + 48, yy, ev, 10.5, C["text"], 600, family=MONO))
        p.append(t(x3 + col3 - 20, yy, tm, 9, C["dim"], anchor="end", family=MONO))
        p.append(t(x3 + 48, yy + 15, det, 9.5, col, 500, family=MONO))

    # Quality gate card under audit chain
    qy = ay + ah + 16
    qh = 1000 - qy - 40
    p.append(card(x3, qy, col3, qh))
    p.append(t(x3 + 22, qy + 32, "Regression gate", 14, C["text"], 700))
    qrows = [("25", "test files"), ("118", "tests passing"), ("40/40", "benchmark scenarios"), ("0", "lint errors")]
    for i, (v, k) in enumerate(qrows):
        yy = qy + 68 + i * 38
        p.append(t(x3 + 24, yy + 4, v, 17, C["cyan"], 700, family=MONO))
        p.append(t(x3 + 92, yy + 4, k, 10.5, C["muted"]))
        if i < len(qrows) - 1:
            p.append(line(x3 + 22, yy + 16, x3 + col3 - 22, yy + 16, stroke=C["border"], opacity=0.6))

    # Bottom left row: security summary cards under col1/col2
    by = cy + ch + 16
    cards_bottom = [
        ("Target-touching tools", "Gated by ROE scope", C["green"]),
        ("Protected API routes", "Verified session required", C["cyan"]),
        ("Redaction layer", "Tool results + voice + stored evals", C["violet"]),
    ]
    bcard_w = (col1 + col2 + 16 - 2 * 16) / 3
    for i, (a, b, col) in enumerate(cards_bottom):
        bx = x0 + i * (bcard_w + 16)
        p.append(card(bx, by, bcard_w, 116))
        p.append(rect(bx + 18, by + 18, 34, 34, 9, fill=col, opacity=0.14))
        p.append(icon("shield" if i == 0 else ("gear" if i == 1 else "book"), bx + 26, by + 25, col, 1.0))
        p.append(t(bx + 18, by + 78, a, 12.5, C["text"], 600))
        p.append(t(bx + 18, by + 96, b, 10, C["dim"]))

    # security gate summary strip
    gw = col1 + col2 + 16
    p.append(card(x0, by + 132, gw, 112))
    p.append(t(x0 + 22, by + 164, "Middleware gate — protected surfaces", 13, C["text"], 700))
    gates = ["POST /api/tools/run", "POST /api/model-lab/runs", "non-GET /api/gesture", "POST /api/workflows/run", "POST /api/mcp", "POST /api/tools/sdk", "non-GET /api/security/*"]
    gx = x0 + 22
    gy = by + 182
    for g in gates:
        w_est = len(g) * 5.7 + 20
        if gx + w_est > x0 + gw - 22:
            gx = x0 + 22
            gy += 30
        p.append(pill(gx, gy, g, color=C["cyan"], h=24, size=9, mono=True))
        gx += w_est + 8
    # audit chain card height + regression quality card below it
    return "".join(p)


# =====================================================================
# 08 — Memory
# =====================================================================
def mock_memory():
    p = [frame("Memory", "Memory & Knowledge", "Saved memory · global memory · knowledge base", badge="3 stores", badge_color=C["cyan"], right_html=topbar_controls(True))]
    x0 = SB + 28
    bw = W - x0 - 28

    grid_w = bw - 330
    # search + tabs (kept inside the left grid column)
    p.append(rect(x0, 92, 360, 42, 21, fill=C["bg0"], stroke=C["border2"]))
    p.append(circle(x0 + 24, 113, 6, stroke=C["muted"], sw=1.6))
    p.append(line(x0 + 28, 118, x0 + 33, 123, stroke=C["muted"], sw=1.6))
    p.append(t(x0 + 46, 118, "Search memories, facts, knowledge…", 12, C["dim"]))
    p.append(pill(x0 + 372, 101, "All", color=C["cyan"], h=24, size=10))
    p.append(pill(x0 + 424, 101, "Saved", color=C["muted"], h=24, size=10))
    p.append(pill(x0 + 490, 101, "Global", color=C["muted"], h=24, size=10))
    p.append(pill(x0 + 562, 101, "Knowledge", color=C["muted"], h=24, size=10))

    # left: memory cards grid
    cards = [
        ("preference", C["cyan"], "Prefers coffee in the morning", "Saved · confidence high", "2h ago"),
        ("fact", C["green"], "Deployment window is Friday 22:00", "Global · pinned", "1d ago"),
        ("preference", C["cyan"], "Likes concise answers with tables", "Saved · profile default", "2d ago"),
        ("project", C["violet"], "AURA project notes: Model Lab v1", "Saved · linked KB", "3d ago"),
        ("kb", C["amber"], "Runbook: local TTS fallback chain", "Knowledge · 2 chunks", "5d ago"),
        ("fact", C["green"], "Python is unavailable — shell scripts only", "Global · system fact", "1w ago"),
        ("kb", C["amber"], "OWASP LLM Top 10 summary", "Knowledge · embedded", "1w ago"),
        ("preference", C["cyan"], "Prefers dark theme + compact layout", "Saved · UI", "2w ago"),
    ]
    cw = (grid_w - 16) / 2
    ch = 122
    for i, (tag, col, text, meta, tm) in enumerate(cards):
        r, c = divmod(i, 2)
        cx = x0 + c * (cw + 16)
        cy = 154 + r * (ch + 14)
        p.append(card(cx, cy, cw, ch))
        p.append(pill(cx + 16, cy + 14, tag, color=col, h=20, size=9, mono=True))
        p.append(t(cx + cw - 16, cy + 28, tm, 9.5, C["dim"], anchor="end"))
        p.append(t(cx + 16, cy + 60, text, 13, C["text"], 600))
        p.append(t(cx + 16, cy + 84, meta, 10, C["muted"]))
        p.append(line(cx + 16, cy + 98, cx + cw - 16, cy + 98, stroke=C["border"], opacity=0.6))
        p.append(t(cx + 16, cy + 112, "Edit", 9.5, C["cyan"], 600))
        p.append(t(cx + 56, cy + 112, "Delete", 9.5, C["dim"], 600))

    # right column
    rx = x0 + grid_w + 22
    rw = W - rx - 28
    p.append(card(rx, 92, rw, 232))
    p.append(t(rx + 20, 124, "Knowledge graph", 14, C["text"], 600))
    p.append(t(rx + 20, 142, "3 stores · linked entities", 10, C["dim"]))
    kx, ky = rx + rw / 2, 208
    kn = [(0, 0, 18, C["cyan"], "aura"), (-74, -42, 12, C["violet"], "model lab"), (70, -46, 12, C["green"], "tools"), (-72, 38, 11, C["amber"], "kb"), (76, 42, 11, C["violet"], "gesture"), (0, 72, 10, C["pink"], "security")]
    for i in range(1, len(kn)):
        p.append(line(kx + kn[0][0], ky + kn[0][1], kx + kn[i][0], ky + kn[i][1], stroke=C["cyan"], opacity=0.25))
    for i, (dx, dy, rad, col, label) in enumerate(kn):
        p.append(circle(kx + dx, ky + dy, rad + 5, fill=col, opacity=0.10))
        p.append(circle(kx + dx, ky + dy, rad, fill=C["bg0"], stroke=col, sw=1.4))
        if i == 0:
            p.append(t(kx + dx, ky + dy + 4, "A", 12, col, 700, anchor="middle"))
        else:
            p.append(circle(kx + dx, ky + dy, 3, fill=col))
    p.append(t(rx + 20, 315, "42 memories · 18 KB chunks", 10.5, C["muted"]))

    p.append(card(rx, 340, rw, 262))
    p.append(t(rx + 20, 372, "Add a memory", 14, C["text"], 600))
    p.append(rect(rx + 20, 390, rw - 40, 40, 10, fill=C["bg0"], stroke=C["border2"]))
    p.append(t(rx + 34, 415, "e.g. I prefer tea after lunch", 11, C["dim"]))
    p.append(t(rx + 20, 456, "Scope", 10, C["dim"], 600))
    p.append(pill(rx + 20, 468, "Saved", color=C["cyan"], h=24, size=10))
    p.append(pill(rx + 90, 468, "Global", color=C["violet"], h=24, size=10))
    p.append(rect(rx + 20, 512, rw - 40, 38, 19, fill="url(#accent)"))
    p.append(t(rx + rw / 2, 536, "Save memory", 12, "#07101f", 700, anchor="middle"))
    p.append(t(rx + 20, 578, "Memory feeds the agent before every provider call.", 10, C["dim"]))

    p.append(card(rx, 618, rw, 274))
    p.append(t(rx + 20, 650, "Retrieval pipeline", 14, C["text"], 600))
    steps = [("Saved + global memory", "top matches by query", C["cyan"]), ("Knowledge base", "vector + keyword hits with citations", C["violet"]), ("Web search", "only when explicitly relevant", C["green"]), ("Provider / local plan", "context injected before the call", C["amber"])]
    for i, (a, b, col) in enumerate(steps):
        yy = 682 + i * 50
        p.append(circle(rx + 30, yy, 6, fill=col, opacity=0.3))
        p.append(circle(rx + 30, yy, 3, fill=col))
        if i < 3:
            p.append(line(rx + 30, yy + 8, rx + 30, yy + 44, stroke=C["border"]))
        p.append(t(rx + 48, yy, a, 11.5, C["text"], 600))
        p.append(t(rx + 48, yy + 16, b, 9.5, C["dim"]))
    return "".join(p)


# =====================================================================
# 09 — Tools
# =====================================================================
def mock_tools():
    p = [frame("Tools", "Tools", "91 built-in tools · tiered permissions · custom tools", badge="91 registered", badge_color=C["cyan"], right_html=topbar_controls(True))]
    x0 = SB + 28
    bw = W - x0 - 28

    # search + filters
    p.append(rect(x0, 92, 420, 42, 21, fill=C["bg0"], stroke=C["border2"]))
    p.append(circle(x0 + 24, 113, 6, stroke=C["muted"], sw=1.6))
    p.append(line(x0 + 28, 118, x0 + 33, 123, stroke=C["muted"], sw=1.6))
    p.append(t(x0 + 46, 118, "Search tools…", 12, C["dim"]))
    filters = [("All", C["cyan"]), ("Tier 0", C["cyan"]), ("Tier 1", C["violet"]), ("Tier 2", C["amber"]), ("Custom", C["green"]), ("Security", C["red"])]
    fx = x0 + 440
    for label, col in filters:
        p.append(pill(fx, 102, label, color=col, h=24, size=10))
        fx += max(58, len(label) * 7 + 28)

    # tier legend
    ly = 152
    legend = [("Tier 0", "read / info — no confirmation", C["cyan"]), ("Tier 1", "confirm once, then run", C["violet"]), ("Tier 2", "confirm every time · shell & OS actions", C["amber"])]
    for i, (a, b, col) in enumerate(legend):
        lx = x0 + i * 300
        p.append(circle(lx + 8, ly + 4, 5, fill=col))
        p.append(t(lx + 22, ly + 8, a, 11.5, C["text"], 700))
        p.append(t(lx + 68, ly + 8, b, 10, C["dim"]))

    tools = [
        ("get_time", "Current time in any timezone", "T0", C["cyan"]),
        ("calculator", "Safe arithmetic expressions", "T0", C["cyan"]),
        ("web_search", "Search the web for current info", "T0", C["cyan"]),
        ("remember_fact", "Store a saved or global memory", "T0", C["cyan"]),
        ("recall_memory", "Retrieve stored memories", "T0", C["cyan"]),
        ("knowledge_search", "RAG search with citations", "T0", C["cyan"]),
        ("system_telemetry", "CPU, memory, processes, uptime", "T0", C["cyan"]),
        ("list_windows", "Open windows with focus state", "T0", C["cyan"]),
        ("fs_scan_directory", "Safe directory tree (allowed roots)", "T0", C["cyan"]),
        ("fs_read_file", "Read file ≤ 2 MB (safe paths)", "T0", C["cyan"]),
        ("eval_list_suites", "Model Lab suites overview", "T0", C["cyan"]),
        ("pointer_click", "Click at normalized coordinates", "T1", C["violet"]),
        ("eval_run_suite", "Run a Model Lab eval suite", "T1", C["violet"]),
        ("fs_delete_item", "Delete a file (requires confirm)", "T2", C["amber"]),
        ("shell_exec", "Run a shell command (confirm each time)", "T2", C["amber"]),
    ]
    gy = 186
    cols = 3
    cw = (bw - 2 * 16) / cols
    ch = 136
    for i, (nm, desc, tier, col) in enumerate(tools):
        r, c = divmod(i, cols)
        cx = x0 + c * (cw + 16)
        cy = gy + r * (ch + 16)
        p.append(card(cx, cy, cw, ch))
        p.append(rect(cx + 18, cy + 18, 38, 38, 10, fill=col, opacity=0.12))
        p.append(icon("tool" if r % 2 == 0 else "flake", cx + 27, cy + 27, col, 1.0) if False else f'<g transform="translate({cx + 27},{cy + 27}) scale(1.0)"><path d="M2 9 H16 M9 2 V16 M4 4 L14 14 M14 4 L4 14" stroke="{col}" stroke-width="1.4" fill="none" stroke-linecap="round"/></g>')
        p.append(t(cx + 68, cy + 34, nm, 13, C["text"], 700, family=MONO))
        p.append(t(cx + 68, cy + 53, desc, 10, C["muted"]))
        p.append(pill(cx + 18, cy + 76, tier, color=col, h=22, size=9.5, mono=True))
        p.append(pill(cx + cw - 18, cy + 76, "REAL" if tier != "T2" else "CONFIRM", color=C["green"] if tier != "T2" else C["amber"], h=22, size=9, anchor="end", mono=True))
        p.append(line(cx + 18, cy + 110, cx + cw - 18, cy + 110, stroke=C["border"], opacity=0.7))
        p.append(t(cx + 18, cy + 126, "View schema", 9.5, C["cyan"], 600))
        p.append(t(cx + 100, cy + 126, "Run", 9.5, C["muted"], 600))

    # footer note
    p.append(rect(x0, 952, bw, 26, 0, fill="none"))
    p.append(t(x0, 966, "Custom tools: template expressions use an allow-listed parser (no eval) · HTTP tools validate schemes · shell tools auto-promote to Tier 2.", 10, C["dim"]))
    return "".join(p)


MOCKS = {
    "01-home": mock_home,
    "02-chat": mock_chat,
    "03-visualisation": mock_vis,
    "04-model-lab": mock_lab,
    "05-gesture": mock_gesture,
    "06-voice-vault": mock_voice,
    "07-security": mock_security,
    "08-memory": mock_memory,
    "09-tools": mock_tools,
}

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    SRC.mkdir(parents=True, exist_ok=True)
    only = sys.argv[1:] if len(sys.argv) > 1 else None
    for name, fn in MOCKS.items():
        if only and name not in only:
            continue
        save(name, fn())
    print("done")
