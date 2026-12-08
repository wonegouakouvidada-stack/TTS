"""Voix Narrative - PWA Text-to-Speech gratuite basée sur edge-tts."""
import re
import struct
import zlib
from functools import lru_cache
from pathlib import Path

import edge_tts
from fastapi import FastAPI, Form, HTTPException
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response, StreamingResponse

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
MAX_CHARS = 30000

app = FastAPI(title="Voix Narrative TTS", docs_url=None, redoc_url=None)

RATE_RE = re.compile(r"^[+-]\d{1,3}%$")
PITCH_RE = re.compile(r"^[+-]\d{1,3}Hz$")
VOICE_RE = re.compile(r"^[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+Neural$")
NO_CACHE = {"Cache-Control": "no-cache"}


# ---------------------------------------------------------------- Pages / PWA
@app.get("/")
async def index():
    return FileResponse(STATIC_DIR / "index.html", media_type="text/html", headers=NO_CACHE)


@app.get("/manifest.json")
async def manifest():
    data = {
        "name": "Voix Narrative",
        "short_name": "Voix",
        "description": "Text-to-Speech narratif gratuit et illimité (edge-tts).",
        "lang": "fr",
        "start_url": "/",
        "scope": "/",
        "id": "/",
        "display": "standalone",
        "orientation": "portrait",
        "background_color": "#0f172a",
        "theme_color": "#0f172a",
        "icons": [
            {"src": "/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
            {"src": "/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
            {"src": "/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "maskable"},
            {"src": "/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
        ],
    }
    return JSONResponse(data, media_type="application/manifest+json", headers=NO_CACHE)


@app.get("/sw.js")
async def service_worker():
    return FileResponse(
        STATIC_DIR / "sw.js",
        media_type="application/javascript",
        headers={"Cache-Control": "no-cache", "Service-Worker-Allowed": "/"},
    )


@app.get("/healthz")
async def healthz():
    return PlainTextResponse("ok")


# ---------------------------------------------------------------- Icônes (PNG générés, sans dépendance)
@lru_cache(maxsize=8)
def make_icon(size: int) -> bytes:
    """Fond #0f172a, disque cyan #38bdf8, triangle 'lecture' sombre. Pleine page (compatible maskable)."""
    bg = (15, 23, 42)
    cyan = (56, 189, 248)
    cx = cy = size / 2
    radius = size * 0.30
    # triangle (en coordonnées relatives)
    ax, ay = 0.43 * size, 0.35 * size
    bx, by = 0.43 * size, 0.65 * size
    tx, ty = 0.67 * size, 0.50 * size

    def sign(px, py, x1, y1, x2, y2):
        return (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2)

    def in_triangle(px, py):
        d1 = sign(px, py, ax, ay, bx, by)
        d2 = sign(px, py, bx, by, tx, ty)
        d3 = sign(px, py, tx, ty, ax, ay)
        neg = d1 < 0 or d2 < 0 or d3 < 0
        pos = d1 > 0 or d2 > 0 or d3 > 0
        return not (neg and pos)

    offs = (0.25, 0.75)
    r2 = radius * radius
    raw = bytearray()
    for y in range(size):
        raw.append(0)  # filtre PNG: none
        for x in range(size):
            acc = [0, 0, 0]
            for oy in offs:
                for ox in offs:
                    px, py = x + ox, y + oy
                    if (px - cx) ** 2 + (py - cy) ** 2 <= r2:
                        col = bg if in_triangle(px, py) else cyan
                    else:
                        col = bg
                    acc[0] += col[0]
                    acc[1] += col[1]
                    acc[2] += col[2]
            raw += bytes((acc[0] // 4, acc[1] // 4, acc[2] // 4))

    def chunk(tag: bytes, payload: bytes) -> bytes:
        body = tag + payload
        return struct.pack(">I", len(payload)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )


def _icon_response(size: int) -> Response:
    return Response(make_icon(size), media_type="image/png", headers={"Cache-Control": "public, max-age=604800"})


@app.get("/icon-192.png")
async def icon_192():
    return _icon_response(192)


@app.get("/icon-512.png")
async def icon_512():
    return _icon_response(512)


@app.get("/apple-touch-icon.png")
async def apple_touch_icon():
    return _icon_response(180)


# ---------------------------------------------------------------- TTS
@app.post("/tts")
async def tts(
    text: str = Form(...),
    voice: str = Form("fr-FR-VivienneMultilingualNeural"),
    rate: str = Form("+0%"),
    pitch: str = Form("+0Hz"),
):
    text = text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Le texte est vide.")
    if len(text) > MAX_CHARS:
        raise HTTPException(status_code=413, detail=f"Texte trop long (maximum {MAX_CHARS} caractères).")
    if not VOICE_RE.match(voice):
        raise HTTPException(status_code=400, detail="Voix invalide.")
    if not RATE_RE.match(rate):
        raise HTTPException(status_code=400, detail="Vitesse invalide (ex. +10% ou -20%).")
    if not PITCH_RE.match(pitch):
        raise HTTPException(status_code=400, detail="Tonalité invalide (ex. +5Hz ou -10Hz).")

    stream = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).stream()

    # On récupère le premier morceau audio avant de répondre : une erreur renvoie ainsi un vrai code HTTP.
    first = None
    try:
        async for chunk in stream:
            if chunk["type"] == "audio":
                first = chunk["data"]
                break
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Échec de la synthèse vocale : {exc}")
    if first is None:
        raise HTTPException(status_code=502, detail="Aucun audio reçu (voix ou texte non pris en charge).")

    async def audio_stream():
        yield first
        try:
            async for chunk in stream:
                if chunk["type"] == "audio":
                    yield chunk["data"]
        except Exception:  # noqa: BLE001
            return

    return StreamingResponse(
        audio_stream(),
        media_type="audio/mpeg",
        headers={"Cache-Control": "no-store", "Content-Disposition": 'inline; filename="narration.mp3"'},
    )
