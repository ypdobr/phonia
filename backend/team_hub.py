"""PHONIA Hetzner Server-Studio (`/api/team/*`) — Cryptographically Hardened v9.0.

Security architecture:
- Zero hashes or secrets accepted as tokens: `POST /api/team/login` verifies plaintext credentials over HTTPS
  using 600,000-iteration PBKDF2-HMAC-SHA256 with unique 16-byte random per-user salts and `hmac.compare_digest`.
- Issues random 256-bit ephemeral session tokens (`secrets.token_urlsafe(32)`) stored only on the server (`0600`).
- Every `/api/team/*` endpoint (read and write) requires a valid active session token (`HTTP 401` otherwise).
- Strict per-IP login rate limiting (`HTTP 429` after 6 failed attempts within 15 minutes).
"""
from __future__ import annotations

import collections
import difflib
import hashlib
import hmac
import importlib
import io
import json
import logging
import os
import re
import secrets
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
_session_lock = threading.Lock()

ROOT_DIR = Path(__file__).resolve().parent.parent
WEB_DIR = (ROOT_DIR / "web").resolve()
INTEGRATIONS_DIR = (ROOT_DIR / "backend" / "integrations").resolve()

PROTECTED_REL_PATHS = {
    "web/team.html",
    "web/admin.html",
    "web/js/team.js",
}

EDITABLE_TEXT_EXTS = {".html", ".js", ".mjs", ".css", ".json", ".py", ".md", ".txt", ".svg", ".csv"}
PBKDF2_ITERATIONS = 600_000
SESSION_TTL_SECONDS = 7 * 86400

# Keyed by SHA-256("phonia-user-v2:" + lowercase_login); values store random 16-byte salt + 600k PBKDF2-HMAC-SHA256 verifier.
# Copying any value from this table grants zero access because endpoints accept only random server-minted session tokens.
USER_VERIFIERS: dict[str, dict[str, str]] = {
    "6de4673424d0de29b9ad448cadc8efb0280b4ca3af2c91d97b930fcb5fca9e6d": {
        "role": "Administrator",
        "salt": "110ff93046395526eb064e803d16c47a",
        "verifier": "29edbec0e5220774e6564ea1b7a986a598785576b8f063e3b2e866b8bd8c1c24",
    },
    "2c966b8488d155176d7080f2339e415c29f537d27227184ec2d72fb8f748ac06": {
        "role": "Team-Vollzugriff",
        "salt": "05e9af18331f56c4aaa23cf7bec9879e",
        "verifier": "f7941ba671a9b2fd0b7cd90bf947ccdd8ad5c64b99e6f7c2ce6d2575fb41f540",
    },
    "fca5280bfed4ee28c8178ef23d534cb79db4f8c49c7ed1508b367487016a96f7": {
        "role": "Frontend & Cloud-Architektur",
        "salt": "8c93cb65bc07179457ab234bb9ef4a02",
        "verifier": "7fe90c9a73bc24224aab337947f184645a740a856eb709f4a30b5e82fd4a6a94",
    },
    "2225dca30511b70ecb68a40a0ad5b16390232a9ab418934ca9869ef93421ccdb": {
        "role": "Phonemerkennung & GOP (/v1/analyses)",
        "salt": "b4c6dd66bbb7a6a00159b1ca4997f12e",
        "verifier": "f31a961d00e908f68cc3e941c558b5f88c0f7dbb3db350ee3ffe244edf5ad029",
    },
    "e2cbaaf1ec1a436b3e9431fc270b8cb3c68427189ee41ce960fe07a84a51841a": {
        "role": "Ballonfahrt & Prosodie (/v1/prosody)",
        "salt": "85e618ecdde8b09913a133e79becf661",
        "verifier": "40984dd85b338c0a57686c200f8ff9738665ec37c79fc2e989fdf04023b984c2",
    },
    "edda80e06f8217f0c3ef5599069322c54fd6d8b985e91379d322077b5142c091": {
        "role": "Fotomodul & Mundkinematik (/v1/fotomodul)",
        "salt": "566efb647cfff9ff5adb322a9d3dd6ca",
        "verifier": "5afd530a4f8cf43319a29d1f4fa6df939a3f688ed9a7b347809d3a308e69a804",
    },
    "e4adae8c2d66612392ab965846cc0d717825ee4d7a4cde9294143d933a29f7ef": {
        "role": "Fotomodul & Mundkinematik (/v1/fotomodul)",
        "salt": "4b61cdb1dc03a05da8f3471a986723d2",
        "verifier": "e4b6a59b69ebaddb8b327621dcec7cc093a9fa9b959de1d752828b942eb63411",
    },
    "db51c22241e483e6eda784b2f696599252e45d4ab6133e62a4a9819888ec3245": {
        "role": "Fotomodul & Visuelle Analyse (/v1/fotomodul)",
        "salt": "24139b13acf91eddb90cb10836915cce",
        "verifier": "2157353c14acf06d4a701d1ac0966cf47f2109a82250071c544be762f49a1adc",
    },
    "84fa6033cfb7f4586746dd184790afde3f3073057cf2848dcde62e73282cb3c5": {
        "role": "Übungskorpus & Evaluation",
        "salt": "ce73983ee6a5ef7bac9eacc5323018f7",
        "verifier": "ccf93675b2a9af88c27af0741a83b25ee142a816a086804f3535764cd0098df5",
    },
    "d14e813e8a4e1563344e15738eb0fe09d257e27534c96db23d9b56d6098bfa27": {
        "role": "Studie & Organisation",
        "salt": "1d13ff9269019dcc2bb6e0126658a2b0",
        "verifier": "94afa3b374668433e502eb94a56f30872d615cb33ea1a51b1675bc43b80c2d8b",
    },
    "75ff0fd4a088a2e0ae0c88316f3e6b0809fd6cf9d85f971b54a456ab76ff1a9a": {
        "role": "Studie & Gebärdensprache",
        "salt": "6959d28f48d1ccfe88db3c9cc923b58e",
        "verifier": "6b64143faef915fce443ecee8876d36fa33984267d3757a2930a08b6a5e0d7c6",
    },
    "827dd56382f4ebd9e7c91d9227d23877d7c88638986c8d34f23f76c662190c76": {
        "role": "Studie & Gebärdensprache",
        "salt": "edaaf6e3b0942f6e56542dbab15a4c2d",
        "verifier": "d978fa4003f6c9154d9bc43789fc4286973510491c3debb067447e7ef70467be",
    },
    "faf0f9d58f093e58bd811e4caabb3c1d49c92be99cb66093105db0e5450dd9ab": {
        "role": "Rekrutierung & Studie",
        "salt": "22a29f7d3977732083c7feece9062fe7",
        "verifier": "49709d9b3beb68e76571a03044a9f8ef04b5532b9850dd9bcd30b182fcf11d49",
    },
    "8814702ace8f7b9145ecfc9bff71e620808bfbedaea78e07e4e006c4abb4a0e8": {
        "role": "Prosodie & Analyse",
        "salt": "24a07ce855c9b15c328471bad700cb6d",
        "verifier": "097973d0559d15e3b515b65a58494cd63698cfba2d97a71072bbf481f30c000d",
    },
    "b75797de09229a4854b405881dc8543cb5e083016dba7797206a1b39a8a4979b": {
        "role": "Betreuung & Infrastruktur",
        "salt": "ae9dcc949db4ed606f6895015660e4de",
        "verifier": "ff364e746093abbbbb4615ecf377861fe1fa6886569ba26fc1d9f6effc02b76a",
    },
    "1691f70db12ba9dac5e5ff85e6c38c0ef1e42e8e350142444d137849055c37ea": {
        "role": "Projektleitung",
        "salt": "8a2c2c487ff5725b51c3765362c71b97",
        "verifier": "51584a81fc100a0d09e9d7994b932f2ebc847d120c7db98f08a6371dd7de362b",
    },
}

_failed_logins: dict[str, list[float]] = {}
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


logging.getLogger("uvicorn.error").addHandler(_RingLogHandler())


def _resolve_data_dir() -> Path:
    preferred = Path(os.environ.get("PHONIA_DATA_DIR", "/app/data"))
    try:
        preferred.mkdir(parents=True, exist_ok=True)
        probe = preferred / ".write_test"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        return preferred
    except Exception:
        fallback = Path(tempfile.gettempdir()) / "phonia_team_data_v2"
        fallback.mkdir(parents=True, exist_ok=True)
        return fallback


DATA_DIR = _resolve_data_dir()
UPLOADS_DIR = DATA_DIR / "uploads_v2"
OVERLAY_DIR = DATA_DIR / "workspace_overlay_v2"
REVISIONS_DIR = DATA_DIR / "revisions_v2"
for _d in (UPLOADS_DIR, OVERLAY_DIR, REVISIONS_DIR):
    _d.mkdir(parents=True, exist_ok=True)
STATE_FILE = DATA_DIR / "team_state_v2.json"
SESSIONS_FILE = DATA_DIR / "sessions_v2.json"

INITIAL_ACTIVITY = [
    {
        "timestamp": "2026-12-31T20:30:00Z",
        "actor": "Server-System",
        "area": "Sicherheit & Klarheit",
        "summary": "PBKDF2-Server-Login (600k Iterationen + Sitzungs-Tokens), ehrliche Simulations-Kennzeichnung und sofortige Video-Löschung im Fotomodul aktiviert.",
        "revisionId": None,
    },
    {
        "timestamp": "2026-12-30T23:50:00Z",
        "actor": "Frontend & Cloud-Architektur",
        "area": "Fotomodul",
        "summary": "Fotomodul (web/fotomodul.html + POST /v1/fotomodul inkl. Übung Kasse – Gasse) für Video-Upload und Ampelfeedback vorbereitet.",
        "revisionId": None,
    },
    {
        "timestamp": "2026-12-30T22:15:00Z",
        "actor": "Frontend & Cloud-Architektur",
        "area": "5 Dorf-Übungen",
        "summary": "Alle 5 offiziellen Dorf-Übungen umgesetzt (1. Mühlrad, 2. Brücke bauen, 3. Ballonfahrt, 4. Hüpfpfad, 5. Satz-Puzzle). Lesebuch entfernt.",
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


def _load_sessions() -> dict[str, dict[str, Any]]:
    if not SESSIONS_FILE.is_file():
        return {}
    try:
        raw = json.loads(SESSIONS_FILE.read_text(encoding="utf-8"))
        now = time.time()
        return {k: v for k, v in raw.items() if isinstance(v, dict) and float(v.get("expires", 0)) > now}
    except Exception:
        return {}


def _save_sessions(sess: dict[str, dict[str, Any]]) -> None:
    SESSIONS_FILE.write_text(json.dumps(sess, ensure_ascii=False), encoding="utf-8")
    try:
        os.chmod(SESSIONS_FILE, 0o600)
    except Exception:
        pass


def get_public_runtime_config() -> dict[str, Any]:
    """Safe, read-only public configuration for Dorf exercises (zero URLs, zero logs, zero file names)."""
    with _state_lock:
        st = _load_state()
    mods = (st.get("endpointsPatch") or {}).get("modules") or {}
    return {
        "status": "ok",
        "showFotomodul": bool((mods.get("mouth_fotomodul") or {}).get("showInVillage", True)),
        "prosodyMode": str((mods.get("prosody_ballon") or {}).get("mode") or "browser_live"),
        "configPatch": st.get("configPatch") or {},
    }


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


def _require_session(token: str | None) -> tuple[str, str]:
    tok = (token or "").strip()
    if len(tok) < 32:
        raise HTTPException(status_code=401, detail="Anmeldung erforderlich.")
    with _session_lock:
        sessions = _load_sessions()
        entry = sessions.get(tok)
    if not entry:
        raise HTTPException(status_code=401, detail="Sitzung abgelaufen oder ungültig. Bitte neu anmelden.")
    return str(entry["loginName"]), str(entry["role"])


@router.post("/login")
async def team_login(req: Request) -> dict[str, Any]:
    ip = _client_ip(req)
    now = time.time()
    recent = [t for t in _failed_logins.get(ip, []) if now - t < 900]
    if len(recent) >= 6:
        raise HTTPException(status_code=429, detail="Zu viele Anmeldeversuche. Bitte 15 Minuten warten.")

    body = await req.json()
    username = re.sub(r"[^a-z0-9_-]", "", str(body.get("username") or "").strip().lower())
    password = str(body.get("password") or "").strip()

    u_hash = hashlib.sha256(("phonia-user-v2:" + username).encode("utf-8")).hexdigest()
    record = USER_VERIFIERS.get(u_hash)

    # Always run 600k PBKDF2 even on unknown username to prevent timing enumeration
    salt_bytes = bytes.fromhex(record["salt"]) if record else b"\x00" * 16
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_bytes, PBKDF2_ITERATIONS)
    expected = record["verifier"] if record else ("ff" * 32)

    if not record or not hmac.compare_digest(dk.hex(), expected):
        recent.append(now)
        _failed_logins[ip] = recent
        raise HTTPException(status_code=401, detail="Benutzername oder Passwort stimmt nicht.")

    session_token = secrets.token_urlsafe(32)
    with _session_lock:
        sessions = _load_sessions()
        sessions[session_token] = {
            "loginName": username,
            "role": record["role"],
            "expires": now + SESSION_TTL_SECONDS,
        }
        _save_sessions(sessions)

    return {
        "status": "ok",
        "token": session_token,
        "loginName": username,
        "role": record["role"],
    }


@router.post("/logout")
def team_logout(x_phonia_token: str | None = Header(default=None)) -> dict[str, Any]:
    tok = (x_phonia_token or "").strip()
    if tok:
        with _session_lock:
            sessions = _load_sessions()
            if tok in sessions:
                del sessions[tok]
                _save_sessions(sessions)
    return {"status": "ok"}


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
        log_server_event("INFO", "boot", f"{restored} gespeicherte Team-Dateien wiederhergestellt.")


with _state_lock:
    _save_state(_load_state())
restore_overlay_on_boot()
log_server_event("INFO", "server", "PHONIA Hetzner Server-Studio v9.0 bereit.")


@router.get("/state")
def get_team_state(x_phonia_token: str | None = Header(default=None)) -> dict[str, Any]:
    _require_session(x_phonia_token)
    with _state_lock:
        st = _load_state()
    disk = shutil.disk_usage(str(DATA_DIR))
    return {
        "status": "ok",
        "serverInfo": {
            "python": sys.version.split()[0],
            "ffmpeg": bool(shutil.which("ffmpeg")),
            "diskFreeGb": round(disk.free / (1024**3), 1),
        },
        **st,
    }


@router.get("/files")
def list_editable_files(x_phonia_token: str | None = Header(default=None)) -> dict[str, Any]:
    _require_session(x_phonia_token)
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
def read_workspace_file(path: str = Query(...), x_phonia_token: str | None = Header(default=None)) -> dict[str, Any]:
    _require_session(x_phonia_token)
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
) -> dict[str, Any]:
    login_name, role = _require_session(x_phonia_token)
    body = await req.json()
    raw_path = str(body.get("path") or "")
    new_content = str(body.get("content") if body.get("content") is not None else "")
    note = str(body.get("note") or "").strip()[:160]

    norm, full = _validate_workspace_path(raw_path, for_write=True)
    if full.suffix.lower() not in EDITABLE_TEXT_EXTS:
        raise HTTPException(status_code=400, detail="Nur Text-/Code-Dateien (.html, .js, .css, .json, .py, .md) sind hier editierbar.")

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

    actor_label = f"{login_name} ({role})"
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
def get_revision_diff(rev_id: str, x_phonia_token: str | None = Header(default=None)) -> dict[str, Any]:
    _require_session(x_phonia_token)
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
    x_phonia_token: str | None = Header(default=None),
) -> dict[str, Any]:
    login_name, role = _require_session(x_phonia_token)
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

    actor_label = f"{login_name} ({role})"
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
) -> dict[str, Any]:
    login_name, role = _require_session(x_phonia_token)
    body = await req.json()
    actor_label = f"{login_name} ({role})"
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
) -> dict[str, Any]:
    login_name, role = _require_session(x_phonia_token)
    body = await req.json()
    text = str(body.get("summary") or "").strip()[:320]
    area = str(body.get("area") or "Team-Update").strip()[:60]
    if not text:
        raise HTTPException(status_code=400, detail="Bitte eine kurze Notiz eingeben.")
    actor_label = f"{login_name} ({role})"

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
    file: UploadFile = File(...),
    targetDir: str = Form("uploads"),
    unpackZip: str = Form("false"),
    note: str = Form(""),
    x_phonia_token: str | None = Header(default=None),
) -> dict[str, Any]:
    login_name, role = _require_session(x_phonia_token)
    raw = await file.read()
    if len(raw) > 120 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Datei zu groß (max. 120 MB).")

    if targetDir not in ALLOWED_TARGET_DIRS:
        targetDir = "uploads"

    clean_orig = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(file.filename or "datei.bin").name)
    ts_slug = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    stored_name = f"{ts_slug}_{clean_orig}"
    (UPLOADS_DIR / stored_name).write_bytes(raw)

    actor_label = f"{login_name} ({role})"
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
def download_uploaded_artifact(
    filename: str,
    token: str = Query(""),
    x_phonia_token: str | None = Header(default=None),
):
    _require_session(x_phonia_token or token)
    safe = Path(filename).name
    target = UPLOADS_DIR / safe
    if not target.is_file():
        raise HTTPException(status_code=404, detail="Datei nicht gefunden.")
    return FileResponse(str(target), filename=safe)


@router.get("/logs")
def get_server_logs(x_phonia_token: str | None = Header(default=None)) -> dict[str, Any]:
    _require_session(x_phonia_token)
    return {"status": "ok", "logs": list(_SERVER_LOGS)}


@router.get("/export.zip")
def export_workspace_backup(
    token: str = Query(""),
    x_phonia_token: str | None = Header(default=None),
) -> StreamingResponse:
    _require_session(x_phonia_token or token)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        if STATE_FILE.is_file():
            zf.write(STATE_FILE, "team_state_v2.json")
        for base_dir in (INTEGRATIONS_DIR, WEB_DIR):
            if not base_dir.is_dir():
                continue
            for p in base_dir.rglob("*"):
                if p.is_file() and "vendor" not in p.parts and "__pycache__" not in p.parts:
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
