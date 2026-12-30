"""Shared Team Control Center & Live Activity Log (`/api/team/*`).

Persists shared module URLs, exercise threshold overrides, uploaded module archives,
and a chronological team change log on the server so every logged-in team member sees
changes immediately without touching localStorage or SSH.
"""
from __future__ import annotations

import json
import os
import re
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse

router = APIRouter(prefix="/api/team", tags=["team_hub"])
_state_lock = threading.Lock()

# Salted SHA-256 digests (`phonia-wp:<vorname>:phonia2027`) — zero personal names in source code
ALLOWED_USER_HASHES: dict[str, str] = {
    "dda80494ed332919092d3098b262cb55e476edb3f42ae6c6a06e40c796510d25": "Administrator",
    "114f5db0428d065648d3a37fb96b0eb04f2dbe13890d3f06590f57b012219099": "PHONIA Team",
    "b889c3fd798d89f2df6c3647525215e4904197b1e5dc25bf80a911da38eaddb0": "Frontend & Cloud-Architektur",
    "f68079c48220d3c3d117d3834d3994bdb42545a6d2ac0cd724dd78af7d6a88a0": "Phonemerkennung & GOP (/v1/analyses)",
    "559747940e06e72cda4c1936dc2c67135f8732e207a55a840e51c545bd1eb036": "Ballonfahrt & Prosodie (/v1/prosody)",
    "6c8396521651c8d96ccd4e4c5acbd8af378fcd2008cd817a2dd158f0526a8b4b": "Fotomodul & Mundkinematik (/v1/fotomodul)",
    "93a48fa4b035642ef9776878b5274012d2a4b2c765fbbcb04f29a50230b100f6": "Fotomodul & Mundkinematik (/v1/fotomodul)",
    "98926b62d172899f025c696dbd766d0e86464bed6eeafbc0f2e19dfae358dac2": "Fotomodul & Visuelle Analyse (/v1/fotomodul)",
    "c563c2e0a53dc86361597ca60fd19780c6f8dfd1b2377e11dd572a2f4fd5acbd": "Übungskorpus & Evaluation",
    "d207b725e83e04e836a0c0590b2dcf4474f4d63242e960ede98f1fd8b3e80094": "Studie & Organisation",
    "b9324b7742f1ed611f94717f31ddc643f7ef957de1b9fe4bf29d9290a086094f": "Studie & Gebärdensprache",
    "0069bef26ac60f2fd5789713202bc0ddc901c87cdd1b0eea54bfdf1a158a0d84": "Studie & Gebärdensprache",
    "5b6024be1b47c31ca3195e55b241535a2e541633717e03bd7fc888e298a61936": "Rekrutierung & Studie",
    "1391e850173a4a0ea66c124031bc6f4edd32e05af79e574cbdaf61ee8be8adcc": "Prosodie & Analyse",
    "37ac6e5186812ec695f9065b6c41789e45b4271800f6db83c23bdf8952ee7828": "Betreuung & Infrastruktur",
    "2c0cf589c2e540a4e1a5e6ec8dc590ca67758250f1122f16994969ef1ed0d1a1": "Projektleitung",
}


def _resolve_data_dir() -> Path:
    preferred = Path(os.environ.get("PHONIA_DATA_DIR", "/app/data"))
    try:
        preferred.mkdir(parents=True, exist_ok=True)
        probe = preferred / ".write_test"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        return preferred
    except Exception:
        fallback = Path(tempfile.gettempdir()) / "phonia_team_data"
        fallback.mkdir(parents=True, exist_ok=True)
        return fallback


DATA_DIR = _resolve_data_dir()
UPLOADS_DIR = DATA_DIR / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
STATE_FILE = DATA_DIR / "team_state.json"

INITIAL_ACTIVITY = [
    {
        "timestamp": "2026-12-31T00:30:00Z",
        "actor": "Frontend & Cloud-Architektur",
        "area": "Cloud & Team-Portal",
        "summary": "Deutscher Cloud-Server (HTTPS + Auto-Update) live geschaltet. Änderungen an Modulen und Schwellen sind hier im Portal für alle sichtbar.",
    },
    {
        "timestamp": "2026-12-30T23:50:00Z",
        "actor": "Frontend & Cloud-Architektur",
        "area": "Fotomodul",
        "summary": "Fotomodul (fotomodul.html + POST /v1/fotomodul) für Video-Upload, synchronisiertes Ergebnisvideo und Ampelfeedback vorbereitet.",
    },
    {
        "timestamp": "2026-12-30T22:15:00Z",
        "actor": "Frontend & Cloud-Architektur",
        "area": "5 Dorf-Übungen",
        "summary": "Alle 5 offiziellen Übungen nach Übergabe umgesetzt (Mühlrad, Brücke bauen, Ballonfahrt, Hüpfpfad, Satz-Puzzle). Lesebuch entfernt.",
    },
]


def _default_state() -> dict[str, Any]:
    return {
        "endpointsPatch": {
            "modules": {
                "phoneme_analyses": {"enabled": True, "url": ""},
                "prosody_ballon": {"mode": "browser_live", "url": ""},
                "mouth_fotomodul": {"showInVillage": True, "enabled": True, "url": ""},
            }
        },
        "configPatch": {},
        "uploads": [],
        "activityLog": list(INITIAL_ACTIVITY),
    }


def _load_state() -> dict[str, Any]:
    if not STATE_FILE.is_file():
        st = _default_state()
        STATE_FILE.write_text(json.dumps(st, ensure_ascii=False, indent=2), encoding="utf-8")
        return st
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except Exception:
        return _default_state()


def _save_state(st: dict[str, Any]) -> None:
    st["activityLog"] = (st.get("activityLog") or [])[:80]
    st["uploads"] = (st.get("uploads") or [])[:40]
    STATE_FILE.write_text(json.dumps(st, ensure_ascii=False, indent=2), encoding="utf-8")
    mods = (st.get("endpointsPatch") or {}).get("modules") or {}
    os.environ["PHONIA_ANALYSES_URL"] = str((mods.get("phoneme_analyses") or {}).get("url") or "").strip()
    os.environ["PHONIA_PROSODY_URL"] = str((mods.get("prosody_ballon") or {}).get("url") or "").strip()
    os.environ["PHONIA_FOTOMODUL_URL"] = str((mods.get("mouth_fotomodul") or {}).get("url") or "").strip()


def _deep_merge(dst: dict[str, Any], src: dict[str, Any]) -> dict[str, Any]:
    for k, v in src.items():
        if isinstance(v, dict) and isinstance(dst.get(k), dict):
            _deep_merge(dst[k], v)
        else:
            dst[k] = v
    return dst


def _require_role(token: str | None) -> str:
    t = (token or "").strip().lower()
    role = ALLOWED_USER_HASHES.get(t)
    if not role:
        raise HTTPException(status_code=401, detail="Ungültige Team-Sitzung. Bitte neu anmelden.")
    return role


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# Initialize runtime env proxies from saved state on boot
with _state_lock:
    _save_state(_load_state())


@router.get("/state")
def get_team_state() -> dict[str, Any]:
    with _state_lock:
        st = _load_state()
    return {"status": "ok", **st}


@router.post("/config")
async def update_shared_config(
    req: Request,
    x_phonia_token: str | None = Header(default=None),
    x_phonia_actor: str | None = Header(default=None),
) -> dict[str, Any]:
    role = _require_role(x_phonia_token)
    body = await req.json()
    actor_label = f"{x_phonia_actor.strip()} ({role})" if (x_phonia_actor and x_phonia_actor.strip()) else role
    summary = str(body.get("summary") or "Gemeinsame Konfiguration aktualisiert.").strip()[:240]
    area = str(body.get("area") or "Konfiguration").strip()[:60]

    with _state_lock:
        st = _load_state()
        if body.get("reset"):
            st["endpointsPatch"] = _default_state()["endpointsPatch"]
            st["configPatch"] = {}
        else:
            if isinstance(body.get("endpointsPatch"), dict):
                _deep_merge(st.setdefault("endpointsPatch", {}), body["endpointsPatch"])
            if isinstance(body.get("configPatch"), dict):
                _deep_merge(st.setdefault("configPatch", {}), body["configPatch"])
        st.setdefault("activityLog", []).insert(
            0,
            {"timestamp": _now_iso(), "actor": actor_label, "area": area, "summary": summary},
        )
        _save_state(st)
    return {"status": "ok", **st}


@router.post("/note")
async def post_team_note(
    req: Request,
    x_phonia_token: str | None = Header(default=None),
    x_phonia_actor: str | None = Header(default=None),
) -> dict[str, Any]:
    role = _require_role(x_phonia_token)
    body = await req.json()
    text = str(body.get("summary") or "").strip()[:320]
    area = str(body.get("area") or "Status-Update").strip()[:60]
    if not text:
        raise HTTPException(status_code=400, detail="Bitte eine kurze Notiz eingeben.")
    actor_label = f"{x_phonia_actor.strip()} ({role})" if (x_phonia_actor and x_phonia_actor.strip()) else role

    with _state_lock:
        st = _load_state()
        st.setdefault("activityLog", []).insert(
            0,
            {"timestamp": _now_iso(), "actor": actor_label, "area": area, "summary": text},
        )
        _save_state(st)
    return {"status": "ok", **st}


@router.post("/upload")
async def upload_module_artifact(
    file: UploadFile = File(...),
    module: str = Form("allgemein"),
    note: str = Form(""),
    x_phonia_token: str | None = Header(default=None),
    x_phonia_actor: str | None = Header(default=None),
) -> dict[str, Any]:
    role = _require_role(x_phonia_token)
    raw = await file.read()
    if len(raw) > 85 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Datei zu groß (max. 85 MB).")

    clean_orig = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(file.filename or "modul.zip").name)
    ts_slug = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    stored_name = f"{ts_slug}_{clean_orig}"
    (UPLOADS_DIR / stored_name).write_bytes(raw)

    actor_label = f"{x_phonia_actor.strip()} ({role})" if (x_phonia_actor and x_phonia_actor.strip()) else role
    size_kb = round(len(raw) / 1024.0, 1)
    entry = {
        "filename": stored_name,
        "originalName": clean_orig,
        "module": module[:40],
        "sizeKb": size_kb,
        "actor": actor_label,
        "note": note.strip()[:200],
        "timestamp": _now_iso(),
        "downloadPath": f"/api/team/uploads/{stored_name}",
    }

    with _state_lock:
        st = _load_state()
        st.setdefault("uploads", []).insert(0, entry)
        st.setdefault("activityLog", []).insert(
            0,
            {
                "timestamp": entry["timestamp"],
                "actor": actor_label,
                "area": f"Datei ({module})",
                "summary": f"Datei „{clean_orig}“ ({size_kb} KB) hochgeladen" + (f" — {note.strip()}" if note.strip() else ""),
            },
        )
        _save_state(st)
    return {"status": "ok", "uploaded": entry, **st}


@router.get("/uploads/{filename}")
def download_uploaded_artifact(filename: str):
    safe = Path(filename).name
    target = UPLOADS_DIR / safe
    if not target.is_file():
        raise HTTPException(status_code=404, detail="Datei nicht gefunden.")
    return FileResponse(str(target), filename=safe)
