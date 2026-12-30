"""PHONIA Hetzner Server Studio (`/api/team/*`).

Gives every authenticated team member WordPress-like full browser access on the Hetzner server:
- Live Overview & Chronological Change Log (with unified Diffs & 1-click Version Revert)
- Full In-Browser File Explorer & Code Editor for BOTH Frontend (`web/`) and Backend (`backend/integrations/`)
  with Python syntax check + live `importlib.reload` hot-activation + persistent `/app/data/workspace_overlay`
- Direct File & ZIP Package Unpacker (e.g. drop `sprachanalyse.zip` into `backend/integrations/phoneme_analyses/` or `.mp4` into `web/signs/`)
- Shared No-Code Thresholds, Corpus & External API Switchboard
- Live Audio/Video Endpoint Tester + Real-Time Python Server Logs + 1-Click Workspace Backup `.zip`
"""
from __future__ import annotations

import collections
import difflib
import importlib
import io
import json
import logging
import os
import re
import shutil
import sys
import tempfile
import threading
import time
import traceback
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, StreamingResponse

router = APIRouter(prefix="/api/team", tags=["team_hub"])
_state_lock = threading.Lock()

ROOT_DIR = Path(__file__).resolve().parent.parent
WEB_DIR = (ROOT_DIR / "web").resolve()
INTEGRATIONS_DIR = (ROOT_DIR / "backend" / "integrations").resolve()

# Core studio shell files remain read-only so no edit can ever lock the team out of /team.html
PROTECTED_REL_PATHS = {
    "web/team.html",
    "web/admin.html",
    "web/js/team.js",
}

EDITABLE_TEXT_EXTS = {".html", ".js", ".mjs", ".css", ".json", ".py", ".md", ".txt", ".svg", ".csv"}

# Salted SHA-256 digests (`phonia-wp:<login>:phonia2027`) — zero plaintext personal names in public git
ALLOWED_USER_HASHES: dict[str, str] = {
    "dda80494ed332919092d3098b262cb55e476edb3f42ae6c6a06e40c796510d25": "Administrator",
    "114f5db0428d065648d3a37fb96b0eb04f2dbe13890d3f06590f57b012219099": "Team-Vollzugriff",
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

# Per-IP brute-force protection
_failed_attempts: dict[str, list[float]] = {}

# Ring buffer for live Hetzner Python server logs
_SERVER_LOGS: collections.deque[dict[str, str]] = collections.deque(maxlen=180)


def log_server_event(level: str, source: str, message: str) -> None:
    _SERVER_LOGS.appendleft(
        {
            "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "level": level.upper(),
            "source": source,
            "message": str(message)[:1500],
        }
    )


class _RingLogHandler(logging.Handler):
    def emit(self, record: logging.LogRecord) -> None:
        if record.levelno >= logging.INFO:
            log_server_event(record.levelname, record.name, self.format(record))


_ring_handler = _RingLogHandler()
logging.getLogger("uvicorn.error").addHandler(_ring_handler)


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
OVERLAY_DIR = DATA_DIR / "workspace_overlay"
REVISIONS_DIR = DATA_DIR / "revisions"
for _d in (UPLOADS_DIR, OVERLAY_DIR, REVISIONS_DIR):
    _d.mkdir(parents=True, exist_ok=True)
STATE_FILE = DATA_DIR / "team_state.json"

INITIAL_ACTIVITY = [
    {
        "timestamp": "2026-12-31T00:52:00Z",
        "actor": "Server-System",
        "area": "Hetzner Server-Studio",
        "summary": "Vollständiger Browser-Arbeitsbereich auf dem deutschen Hetzner-Server aktiv: Frontend-Dateien (web/), Python-Backends (backend/integrations/), Live-Diffs, ZIP-Entpacker und Server-Logs direkt im Browser bearbeitbar.",
        "revisionId": None,
    },
    {
        "timestamp": "2026-12-30T23:50:00Z",
        "actor": "Frontend & Cloud-Architektur",
        "area": "Fotomodul",
        "summary": "Fotomodul (web/fotomodul.html + backend/integrations/mouth_fotomodul/router.py) für Video-Upload, Ergebnisvideo und Ampelfeedback eingerichtet.",
        "revisionId": None,
    },
    {
        "timestamp": "2026-12-30T22:15:00Z",
        "actor": "Frontend & Cloud-Architektur",
        "area": "5 Dorf-Übungen",
        "summary": "5 offizielle Dorf-Übungen umgesetzt (1. Mühlrad, 2. Brücke bauen, 3. Ballonfahrt, 4. Hüpfpfad, 5. Satz-Puzzle). Lesebuch entfernt.",
        "revisionId": None,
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
    st["activityLog"] = (st.get("activityLog") or [])[:120]
    st["uploads"] = (st.get("uploads") or [])[:60]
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


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _client_ip(req: Request) -> str:
    xff = req.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    return (req.client.host if req.client else "unknown") or "unknown"


def _require_role(req: Request, token: str | None) -> str:
    ip = _client_ip(req)
    now = time.time()
    recent = [t for t in _failed_attempts.get(ip, []) if now - t < 600]
    if len(recent) >= 12:
        raise HTTPException(status_code=429, detail="Zu viele Fehlversuche. Bitte 10 Minuten warten.")
    t = (token or "").strip().lower()
    role = ALLOWED_USER_HASHES.get(t)
    if not role:
        recent.append(now)
        _failed_attempts[ip] = recent
        raise HTTPException(status_code=401, detail="Ungültige Team-Sitzung. Bitte neu anmelden.")
    return role


def _validate_workspace_path(rel_path: str, for_write: bool = False) -> tuple[str, Path]:
    norm = rel_path.strip().replace("\\", "/").lstrip("/")
    if not norm or ".." in norm.split("/"):
        raise HTTPException(status_code=400, detail="Ungültiger Dateipfad.")
    if for_write and norm in PROTECTED_REL_PATHS:
        raise HTTPException(status_code=403, detail="Diese Systemdatei des Team-Portals ist schreibgeschützt.")

    full = (ROOT_DIR / norm).resolve()
    in_web = full == WEB_DIR or WEB_DIR in full.parents
    in_int = full == INTEGRATIONS_DIR or INTEGRATIONS_DIR in full.parents
    if not (in_web or in_int):
        raise HTTPException(status_code=403, detail="Zugriff nur auf web/ und backend/integrations/ erlaubt.")
    if "vendor" in full.parts and for_write:
        raise HTTPException(status_code=403, detail="Drittanbieter-Bibliotheken unter web/vendor/ sind schreibgeschützt.")
    return norm, full


def _hot_reload_if_python(norm_rel: str) -> str | None:
    if not norm_rel.endswith(".py") or not norm_rel.startswith("backend/integrations/"):
        return None
    parts = norm_rel[:-3].split("/")
    mod_name = ".".join(parts)
    try:
        if mod_name in sys.modules:
            importlib.reload(sys.modules[mod_name])
        else:
            importlib.import_module(mod_name)
        # If a submodule inside an integration folder changed, also reload that folder's router
        if len(parts) >= 3:
            router_mod = f"backend.integrations.{parts[2]}.router"
            if router_mod != mod_name and router_mod in sys.modules:
                importlib.reload(sys.modules[router_mod])
        log_server_event("INFO", "hot-reload", f"Python-Modul live neu geladen: {mod_name}")
        return f"Python-Modul {mod_name} live aktiviert"
    except Exception as exc:
        tb = traceback.format_exc()
        log_server_event("ERROR", "hot-reload", f"Fehler beim Laden von {mod_name}: {exc}\n{tb}")
        return f"Warnung beim Laden von {mod_name}: {exc} (Details im Tab Server-Logs)"


def restore_overlay_on_boot() -> None:
    if not OVERLAY_DIR.is_dir():
        return
    restored = 0
    for src in OVERLAY_DIR.rglob("*"):
        if src.is_file():
            rel = src.relative_to(OVERLAY_DIR).as_posix()
            if rel in PROTECTED_REL_PATHS:
                continue
            dst = (ROOT_DIR / rel).resolve()
            if WEB_DIR in dst.parents or INTEGRATIONS_DIR in dst.parents:
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dst)
                restored += 1
                if rel.endswith(".py"):
                    _hot_reload_if_python(rel)
    if restored:
        log_server_event("INFO", "boot", f"{restored} gespeicherte Team-Dateien aus /app/data wiederhergestellt.")


with _state_lock:
    _save_state(_load_state())
restore_overlay_on_boot()
log_server_event("INFO", "server", "PHONIA Hetzner Server-Studio bereit.")


@router.get("/state")
def get_team_state() -> dict[str, Any]:
    with _state_lock:
        st = _load_state()
    disk = shutil.disk_usage(str(DATA_DIR))
    return {
        "status": "ok",
        "serverInfo": {
            "python": sys.version.split()[0],
            "ffmpeg": bool(shutil.which("ffmpeg")),
            "diskFreeGb": round(disk.free / (1024**3), 1),
            "dataDir": str(DATA_DIR),
        },
        **st,
    }


@router.get("/files")
def list_Editable_files() -> dict[str, Any]:
    items: list[dict[str, Any]] = []
    for base_dir, group_label in ((INTEGRATIONS_DIR, "Backend (Python-Modelle)"), (WEB_DIR, "Frontend (Dorf-GUI)")):
        if not base_dir.is_dir():
            continue
        for p in sorted(base_dir.rglob("*")):
            if not p.is_file():
                continue
            if "vendor" in p.parts or "__pycache__" in p.parts or p.name.startswith("."):
                continue
            rel = p.relative_to(ROOT_DIR).as_posix()
            if rel in PROTECTED_REL_PATHS:
                continue
            ext = p.suffix.lower()
            items.append(
                {
                    "path": rel,
                    "group": group_label,
                    "editable": ext in EDITABLE_TEXT_EXTS and p.stat().st_size < 600_000,
                    "sizeKb": round(p.stat().st_size / 1024.0, 1),
                    "mtime": datetime.fromtimestamp(p.stat().st_mtime, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                }
            )
    return {"status": "ok", "files": items}


@router.get("/files/read")
def read_workspace_file(path: str = Query(...)) -> dict[str, Any]:
    norm, full = _validate_workspace_path(path, for_write=False)
    if not full.is_file():
        raise HTTPException(status_code=404, detail=f"Datei nicht gefunden: {norm}")
    if full.suffix.lower() not in EDITABLE_TEXT_EXTS:
        raise HTTPException(status_code=400, detail="Binärdatei — kann nicht im Text-Editor geöffnet werden.")
    content = full.read_text(encoding="utf-8", errors="replace")
    return {"status": "ok", "path": norm, "readonly": norm in PROTECTED_REL_PATHS, "content": content}


@router.post("/files/write")
async def write_workspace_file(
    req: Request,
    x_phonia_token: str | None = Header(default=None),
    x_phonia_actor: str | None = Header(default=None),
) -> dict[str, Any]:
    role = _require_role(req, x_phonia_token)
    body = await req.json()
    raw_path = str(body.get("path") or "")
    new_content = str(body.get("content") if body.get("content") is not None else "")
    note = str(body.get("note") or "").strip()[:160]

    norm, full = _validate_workspace_path(raw_path, for_write=True)
    if full.suffix.lower() not in EDITABLE_TEXT_EXTS:
        raise HTTPException(status_code=400, detail="Nur Text-/Code-Dateien (.html, .js, .css, .json, .py, .md) sind hier editierbar.")

    # Pre-save syntax guards so typos never break the running server!
    if full.suffix.lower() == ".json":
        try:
            json.loads(new_content)
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=400, detail=f"Ungültiges JSON in Zeile {exc.lineno}, Spalte {exc.colno}: {exc.msg}")

    if full.suffix.lower() == ".py":
        try:
            compile(new_content, norm, "exec")
        except SyntaxError as exc:
            raise HTTPException(status_code=400, detail=f"Python-Syntaxfehler in Zeile {exc.lineno}: {exc.msg}")

    old_content = full.read_text(encoding="utf-8", errors="replace") if full.is_file() else ""
    diff_lines = list(
        difflib.unified_diff(
            old_content.splitlines(),
            new_content.splitlines(),
            fromfile=f"a/{norm}",
            tofile=f"b/{norm}",
            lineterm="",
        )
    )
    added = sum(1 for l in diff_lines if l.startswith("+") and not l.startswith("+++"))
    removed = sum(1 for l in diff_lines if l.startswith("-") and not l.startswith("---"))

    full.parent.mkdir(parents=True, exist_ok=True)
    full.write_text(new_content, encoding="utf-8", newline="\n")

    overlay_target = OVERLAY_DIR / norm
    overlay_target.parent.mkdir(parents=True, exist_ok=True)
    overlay_target.write_text(new_content, encoding="utf-8", newline="\n")

    reload_msg = _hot_reload_if_python(norm)

    actor_label = f"{x_phonia_actor.strip().lower()} ({role})" if (x_phonia_actor and x_phonia_actor.strip()) else role
    rev_id = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S_") + uuid.uuid4().hex[:6]
    rev_payload = {
        "revisionId": rev_id,
        "timestamp": _now_iso(),
        "actor": actor_label,
        "path": norm,
        "existedBefore": bool(old_content),
        "previousContent": old_content,
        "diff": "\n".join(diff_lines[:400]) if diff_lines else "(keine Textänderung)",
        "added": added,
        "removed": removed,
    }
    (REVISIONS_DIR / f"{rev_id}.json").write_text(json.dumps(rev_payload, ensure_ascii=False, indent=2), encoding="utf-8")

    summary = f"Datei gespeichert: {norm} (+{added} / -{removed} Zeilen)"
    if note:
        summary += f" — {note}"
    if reload_msg:
        summary += f" [{reload_msg}]"

    log_server_event("INFO", "editor", f"{actor_label}: {summary}")

    with _state_lock:
        st = _load_state()
        st.setdefault("activityLog", []).insert(
            0,
            {
                "timestamp": rev_payload["timestamp"],
                "actor": actor_label,
                "area": "Backend-Code" if norm.startswith("backend/") else "Frontend-GUI",
                "summary": summary,
                "revisionId": rev_id,
                "path": norm,
            },
        )
        _save_state(st)

    return {"status": "ok", "revisionId": rev_id, "reload": reload_msg, "added": added, "removed": removed}


@router.get("/revisions/{rev_id}")
def get_revision_diff(rev_id: str) -> dict[str, Any]:
    safe = re.sub(r"[^A-Za-z0-9_-]", "", rev_id)
    p = REVISIONS_DIR / f"{safe}.json"
    if not p.is_file():
        raise HTTPException(status_code=404, detail="Revision nicht gefunden.")
    data = json.loads(p.read_text(encoding="utf-8"))
    return {
        "status": "ok",
        "revisionId": data["revisionId"],
        "timestamp": data["timestamp"],
        "actor": data["actor"],
        "path": data["path"],
        "diff": data["diff"],
    }


@router.post("/revisions/{rev_id}/revert")
def revert_revision(
    rev_id: str,
    req: Request,
    x_phonia_token: str | None = Header(default=None),
    x_phonia_actor: str | None = Header(default=None),
) -> dict[str, Any]:
    role = _require_role(req, x_phonia_token)
    safe = re.sub(r"[^A-Za-z0-9_-]", "", rev_id)
    p = REVISIONS_DIR / f"{safe}.json"
    if not p.is_file():
        raise HTTPException(status_code=404, detail="Revision nicht gefunden.")
    data = json.loads(p.read_text(encoding="utf-8"))
    norm, full = _validate_workspace_path(data["path"], for_write=True)
    prev = data.get("previousContent") or ""
    full.write_text(prev, encoding="utf-8", newline="\n")
    overlay_target = OVERLAY_DIR / norm
    overlay_target.parent.mkdir(parents=True, exist_ok=True)
    overlay_target.write_text(prev, encoding="utf-8", newline="\n")
    _hot_reload_if_python(norm)

    actor_label = f"{x_phonia_actor.strip().lower()} ({role})" if (x_phonia_actor and x_phonia_actor.strip()) else role
    with _state_lock:
        st = _load_state()
        st.setdefault("activityLog", []).insert(
            0,
            {
                "timestamp": _now_iso(),
                "actor": actor_label,
                "area": "Wiederherstellung",
                "summary": f"Vorherige Version von {norm} wiederhergestellt (aus Revision {safe})",
                "revisionId": None,
            },
        )
        _save_state(st)
    return {"status": "ok", "path": norm}


@router.post("/config")
async def update_shared_config(
    req: Request,
    x_phonia_token: str | None = Header(default=None),
    x_phonia_actor: str | None = Header(default=None),
) -> dict[str, Any]:
    role = _require_role(req, x_phonia_token)
    body = await req.json()
    actor_label = f"{x_phonia_actor.strip().lower()} ({role})" if (x_phonia_actor and x_phonia_actor.strip()) else role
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
            {"timestamp": _now_iso(), "actor": actor_label, "area": area, "summary": summary, "revisionId": None},
        )
        _save_state(st)
    log_server_event("INFO", "config", f"{actor_label}: {summary}")
    return {"status": "ok", **st}


@router.post("/note")
async def post_team_note(
    req: Request,
    x_phonia_token: str | None = Header(default=None),
    x_phonia_actor: str | None = Header(default=None),
) -> dict[str, Any]:
    role = _require_role(req, x_phonia_token)
    body = await req.json()
    text = str(body.get("summary") or "").strip()[:320]
    area = str(body.get("area") or "Team-Update").strip()[:60]
    if not text:
        raise HTTPException(status_code=400, detail="Bitte eine kurze Notiz eingeben.")
    actor_label = f"{x_phonia_actor.strip().lower()} ({role})" if (x_phonia_actor and x_phonia_actor.strip()) else role

    with _state_lock:
        st = _load_state()
        st.setdefault("activityLog", []).insert(
            0,
            {"timestamp": _now_iso(), "actor": actor_label, "area": area, "summary": text, "revisionId": None},
        )
        _save_state(st)
    return {"status": "ok", **st}


ALLOWED_TARGET_DIRS = {
    "uploads": None,
    "backend/integrations/phoneme_analyses": "backend/integrations/phoneme_analyses",
    "backend/integrations/prosody_ballon": "backend/integrations/prosody_ballon",
    "backend/integrations/mouth_fotomodul": "backend/integrations/mouth_fotomodul",
    "web/signs": "web/signs",
    "web/img": "web/img",
    "web/samples": "web/samples",
}


@router.post("/upload")
async def upload_module_artifact(
    req: Request,
    file: UploadFile = File(...),
    targetDir: str = Form("uploads"),
    unpackZip: str = Form("false"),
    note: str = Form(""),
    x_phonia_token: str | None = Header(default=None),
    x_phonia_actor: str | None = Header(default=None),
) -> dict[str, Any]:
    role = _require_role(req, x_phonia_token)
    raw = await file.read()
    if len(raw) > 120 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Datei zu groß (max. 120 MB).")

    if targetDir not in ALLOWED_TARGET_DIRS:
        targetDir = "uploads"

    clean_orig = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(file.filename or "datei.bin").name)
    ts_slug = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    stored_name = f"{ts_slug}_{clean_orig}"
    (UPLOADS_DIR / stored_name).write_bytes(raw)

    actor_label = f"{x_phonia_actor.strip().lower()} ({role})" if (x_phonia_actor and x_phonia_actor.strip()) else role
    size_kb = round(len(raw) / 1024.0, 1)
    unpacked_count = 0
    deployed_into = None

    ws_rel_dir = ALLOWED_TARGET_DIRS[targetDir]
    if ws_rel_dir:
        dest_root = (ROOT_DIR / ws_rel_dir).resolve()
        overlay_root = (OVERLAY_DIR / ws_rel_dir).resolve()
        dest_root.mkdir(parents=True, exist_ok=True)
        overlay_root.mkdir(parents=True, exist_ok=True)

        if unpackZip.lower() == "true" and clean_orig.lower().endswith(".zip"):
            try:
                with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                    for member in zf.infolist():
                        if member.is_dir():
                            continue
                        m_rel = Path(member.filename).as_posix().lstrip("/")
                        if ".." in m_rel.split("/") or "__MACOSX" in m_rel:
                            continue
                        out_f = (dest_root / m_rel).resolve()
                        ov_f = (overlay_root / m_rel).resolve()
                        if dest_root not in out_f.parents and out_f != dest_root:
                            continue
                        rel_chk = out_f.relative_to(ROOT_DIR).as_posix()
                        if rel_chk in PROTECTED_REL_PATHS:
                            continue
                        out_f.parent.mkdir(parents=True, exist_ok=True)
                        ov_f.parent.mkdir(parents=True, exist_ok=True)
                        data_bytes = zf.read(member)
                        out_f.write_bytes(data_bytes)
                        ov_f.write_bytes(data_bytes)
                        unpacked_count += 1
                        if rel_chk.endswith(".py"):
                            _hot_reload_if_python(rel_chk)
                deployed_into = f"{ws_rel_dir}/ ({unpacked_count} Dateien entpackt)"
            except zipfile.BadZipFile:
                raise HTTPException(status_code=400, detail="Ungültiges ZIP-Archiv.")
        else:
            out_f = (dest_root / clean_orig).resolve()
            ov_f = (overlay_root / clean_orig).resolve()
            rel_chk = out_f.relative_to(ROOT_DIR).as_posix()
            if rel_chk in PROTECTED_REL_PATHS:
                raise HTTPException(status_code=403, detail="Geschützte Systemdatei.")
            out_f.write_bytes(raw)
            ov_f.write_bytes(raw)
            if rel_chk.endswith(".py"):
                _hot_reload_if_python(rel_chk)
            deployed_into = rel_chk

    entry = {
        "filename": stored_name,
        "originalName": clean_orig,
        "module": targetDir,
        "deployedInto": deployed_into,
        "sizeKb": size_kb,
        "actor": actor_label,
        "note": note.strip()[:200],
        "timestamp": _now_iso(),
        "downloadPath": f"/api/team/uploads/{stored_name}",
    }

    action_desc = (
        f"ZIP „{clean_orig}“ direkt nach {deployed_into} auf dem Server entpackt"
        if unpacked_count
        else (
            f"Datei direkt nach {deployed_into} auf dem Server gespeichert ({size_kb} KB)"
            if deployed_into
            else f"Datei „{clean_orig}“ ({size_kb} KB) im Team-Speicher abgelegt"
        )
    )
    if note.strip():
        action_desc += f" — {note.strip()}"

    log_server_event("INFO", "upload", f"{actor_label}: {action_desc}")

    with _state_lock:
        st = _load_state()
        st.setdefault("uploads", []).insert(0, entry)
        st.setdefault("activityLog", []).insert(
            0,
            {
                "timestamp": entry["timestamp"],
                "actor": actor_label,
                "area": targetDir,
                "summary": action_desc,
                "revisionId": None,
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


@router.get("/logs")
def get_server_logs(req: Request, x_phonia_token: str | None = Header(default=None)) -> dict[str, Any]:
    _require_role(req, x_phonia_token)
    return {"status": "ok", "logs": list(_SERVER_LOGS)}


@router.get("/export.zip")
def export_workspace_backup(req: Request, token: str = Query("")) -> StreamingResponse:
    _require_role(req, token)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        if STATE_FILE.is_file():
            zf.write(STATE_FILE, "team_state.json")
        for base_dir in (INTEGRATIONS_DIR, WEB_DIR):
            if not base_dir.is_dir():
                continue
            for p in base_dir.rglob("*"):
                if p.is_file() and "vendor" not in p.parts and "__pycache__" not in p.parts:
                    # Skip large static media in quick code backup unless inside overlay
                    rel = p.relative_to(ROOT_DIR).as_posix()
                    if p.suffix.lower() in EDITABLE_TEXT_EXTS or (OVERLAY_DIR / rel).is_file():
                        zf.write(p, rel)
    buf.seek(0)
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%d_%H%M")
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="phonia_hetzner_workspace_{ts}.zip"'},
    )
