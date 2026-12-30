"""PHONIA Unified Modular Backend.

Serves:
1. The complete Dorf web interface from `../web` at `/`
2. Isolated REST module endpoints:
   - `POST /v1/analyses`  (`backend/integrations/phoneme_analyses/router.py`)
   - `POST /v1/prosody`   (`backend/integrations/prosody_ballon/router.py`)
   - `POST /v1/fotomodul` (`backend/integrations/mouth_fotomodul/router.py`)
   - `GET  /api/health`   (container & module readiness check)
"""
from __future__ import annotations

import mimetypes
import os
from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from fastapi.staticfiles import StaticFiles

from backend.integrations.mouth_fotomodul.router import router as fotomodul_router
from backend.integrations.phoneme_analyses.router import phoneme_status, router as phoneme_router
from backend.integrations.prosody_ballon.router import prosody_status, router as prosody_router
from backend.team_hub import router as team_router

for ext, mime in (
    (".js", "text/javascript"),
    (".mjs", "text/javascript"),
    (".json", "application/json"),
    (".css", "text/css"),
    (".webp", "image/webp"),
    (".mp4", "video/mp4"),
    (".svg", "image/svg+xml"),
):
    mimetypes.add_type(mime, ext)

ROOT_DIR = Path(__file__).resolve().parent.parent
WEB_DIR = ROOT_DIR / "web"

app = FastAPI(title="PHONIA Self-Service Dorf & Modular API", version="8.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(phoneme_router)
app.include_router(prosody_router)
app.include_router(fotomodul_router)
app.include_router(team_router)


@app.get("/api/tls-check")
def tls_check(domain: str = "") -> dict:
    d = domain.strip().lower()
    allowed_env = (os.environ.get("PHONIA_DOMAIN") or "").strip().lower()
    if (
        "phonia" in d
        or "sprachtraining" in d
        or d.endswith((".sslip.io", ".nip.io", ".fh-swf.de"))
        or (allowed_env and d == allowed_env)
    ):
        return {"ok": True, "domain": d}
    raise HTTPException(status_code=403, detail="Unauthorized domain")


@app.get("/api/health")
@app.get("/api/v1/health")
def health() -> dict:
    return {
        "status": "ok",
        "version": "8.0",
        "web_mounted": WEB_DIR.is_dir(),
        "modules": {
            "phoneme_analyses": phoneme_status(),
            "prosody_ballon": prosody_status(),
            "mouth_fotomodul": {
                "endpoint": "/v1/fotomodul",
                "proxy_url": bool((os.environ.get("PHONIA_FOTOMODUL_URL") or "").strip()),
            },
        },
    }


if WEB_DIR.is_dir():
    @app.get("/")
    def index_redirect():
        return RedirectResponse("/index.html")

    app.mount("/", StaticFiles(directory=str(WEB_DIR), html=True), name="web")


if __name__ == "__main__":
    port = int(os.environ.get("PORT", os.environ.get("PHONIA_PORT", "7860")))
    uvicorn.run(app, host="0.0.0.0", port=port)
