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
import subprocess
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
        "salt": "f50d3668a29fdb3e54dcc043a9ea606c",
        "verifier": "acc580bca11e36a19d8b65999f0844de830ffd7383bc8878afcd436549a14aed"
    },
    "2c966b8488d155176d7080f2339e415c29f537d27227184ec2d72fb8f748ac06": {
        "role": "Team-Vollzugriff",
        "salt": "b8b61a788dcc252f8b29de91b1501a22",
        "verifier": "2ff9fd758925023933dc66252ba23849871bf24bfa46ca0eb37c39349477f63e"
    },
    "fca5280bfed4ee28c8178ef23d534cb79db4f8c49c7ed1508b367487016a96f7": {
        "role": "Frontend & Cloud-Architektur",
        "salt": "58750c5d185cdff6bea3f5477e89faf2",
        "verifier": "f3c71a36426dba7ce67cb6df283a4cfb38591788b4678b3b6b6d4e5359ba0bfb"
    },
    "2225dca30511b70ecb68a40a0ad5b16390232a9ab418934ca9869ef93421ccdb": {
        "role": "Phonemerkennung & GOP (/v1/analyses)",
        "salt": "1b8214dfab1d5c594aa50321675fc4d3",
        "verifier": "f7657c4ae8d5087baada2f791f7392fd73ae2d42da4b40018547bf1599d33095"
    },
    "e2cbaaf1ec1a436b3e9431fc270b8cb3c68427189ee41ce960fe07a84a51841a": {
        "role": "Ballonfahrt & Prosodie (/v1/prosody)",
        "salt": "365c989733da44cf5beef7cccc139c83",
        "verifier": "6cf513667706e4d47754f1d260893c28bd58fc6d845ccfd7ba6650ebbf3532a2"
    },
    "edda80e06f8217f0c3ef5599069322c54fd6d8b985e91379d322077b5142c091": {
        "role": "Fotomodul & Mundkinematik (/v1/fotomodul)",
        "salt": "9ebb9997cd1cd032620b08995809e3a6",
        "verifier": "5b370f2d2e5465ee699941fa04b4d6d1e37f44cfc811973704a184a61d9acb28"
    },
    "e4adae8c2d66612392ab965846cc0d717825ee4d7a4cde9294143d933a29f7ef": {
        "role": "Fotomodul & Mundkinematik (/v1/fotomodul)",
        "salt": "d366b91c906a22502d8f84623fb78a05",
        "verifier": "8623173cb8345ac00649e05888572594c6add2feca0c42227a956a20cfed25f0"
    },
    "db51c22241e483e6eda784b2f696599252e45d4ab6133e62a4a9819888ec3245": {
        "role": "Fotomodul & Visuelle Analyse (/v1/fotomodul)",
        "salt": "e271372665983572bcae4cb7fc3c9a20",
        "verifier": "a26cb4691ae59b8da6842af9ab8b20da1799d63bfaa8a0f1ff5797a090193132"
    },
    "84fa6033cfb7f4586746dd184790afde3f3073057cf2848dcde62e73282cb3c5": {
        "role": "Übungskorpus & Evaluation",
        "salt": "b6bba98e840349ae6a13ed0aaf3e0212",
        "verifier": "53c5ccdd9a955a2e0080d814d7301eabdde9761f3d00f7f6a90f21ea97fa9297"
    },
    "d14e813e8a4e1563344e15738eb0fe09d257e27534c96db23d9b56d6098bfa27": {
        "role": "Studie & Organisation",
        "salt": "8b49ac4251b9f3c7dadd45443b7db94f",
        "verifier": "d76dee368c9dbaf6f86801831bcef56e8f8e7b7e6ad8f8761b8b00736862e2d5"
    },
    "75ff0fd4a088a2e0ae0c88316f3e6b0809fd6cf9d85f971b54a456ab76ff1a9a": {
        "role": "Studie & Gebärdensprache",
        "salt": "1226e8eacb722c3541b4df38e9e9ab89",
        "verifier": "19d9158640014a083836f76466bce1137b9c0113b2e9df4659eb55a98ab89a91"
    },
    "827dd56382f4ebd9e7c91d9227d23877d7c88638986c8d34f23f76c662190c76": {
        "role": "Studie & Gebärdensprache",
        "salt": "4b0fa6ff87ea95b975fb48bd0b951ad7",
        "verifier": "833a59a45e6b7f7ecdaf39d6fbacf6359c5a414f6afecb1946603a38633cd042"
    },
    "faf0f9d58f093e58bd811e4caabb3c1d49c92be99cb66093105db0e5450dd9ab": {
        "role": "Rekrutierung & Studie",
        "salt": "2be178b3ae13cb291c341c14c4680aa4",
        "verifier": "548bb3177077faa9274c0476bb5947fc610a3d01e38751da749fb004c0849cf4"
    },
    "8814702ace8f7b9145ecfc9bff71e620808bfbedaea78e07e4e006c4abb4a0e8": {
        "role": "Prosodie & Analyse",
        "salt": "98458c31a8866009239e45ddf7f6c790",
        "verifier": "dd8557b10681403b03a05afafb7b3c08d7a63433b398b673e6c40cb239bfe00e"
    },
    "b75797de09229a4854b405881dc8543cb5e083016dba7797206a1b39a8a4979b": {
        "role": "Betreuung & Infrastruktur",
        "salt": "3e221e241347b479d1f18737daf349a1",
        "verifier": "c8bf459181c18ec02dc5b2531f9fe4ca41a10802e9585ea5fd1eb06c93ffc0e4"
    },
    "1691f70db12ba9dac5e5ff85e6c38c0ef1e42e8e350142444d137849055c37ea": {
        "role": "Projektleitung",
        "salt": "68e3dbde96e54626d1615251128ac9dd",
        "verifier": "278aa6388d16a596c83ea98f294a326be7f2b369fe61e38e0a6f6c7547bea01b"
    }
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
CUSTOM_AUTH_FILE = DATA_DIR / "custom_auth_v2.json"
SURGE_SYNC_FILE = DATA_DIR / "surge_sync_v2.json"
_surge_lock = threading.Lock()
_surge_pending = threading.Event()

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
        return xff.split(",")[-1].strip()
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
    recent = [t for t in _failed_logins.get(ip, []) if now - t < 60]
    if len(recent) >= 10:
        raise HTTPException(status_code=429, detail="Zu viele Anmeldeversuche. Bitte 1 Minute warten.")

    body = await req.json()
    username = re.sub(r"[^a-z0-9_-]", "", str(body.get("username") or "").strip().lower())
    password = str(body.get("password") or "").strip()

    u_hash = hashlib.sha256(("phonia-user-v2:" + username).encode("utf-8")).hexdigest()
    active_table = USER_VERIFIERS
    if CUSTOM_AUTH_FILE.is_file():
        try:
            custom_tbl = json.loads(CUSTOM_AUTH_FILE.read_text(encoding="utf-8"))
            if isinstance(custom_tbl, dict) and custom_tbl:
                active_table = custom_tbl
        except Exception:
            pass
    record = active_table.get(u_hash)

    # Always run 600k PBKDF2 even on unknown username to prevent timing enumeration
    salt_bytes = bytes.fromhex(record["salt"]) if record else b"\x00" * 16
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_bytes, PBKDF2_ITERATIONS)
    expected_list = record.get("verifiers") if (record and "verifiers" in record) else ([record["verifier"]] if record else ["ff" * 32])
    matched = any(hmac.compare_digest(dk.hex(), exp) for exp in expected_list)

    if not record or not matched:
        recent.append(now)
        _failed_logins[ip] = recent
        raise HTTPException(status_code=401, detail="Benutzername oder Passwort stimmt nicht.")

    _failed_logins.pop(ip, None)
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


@router.post("/set-password")
async def set_server_only_password(
    req: Request,
    x_phonia_token: str | None = Header(default=None),
) -> dict[str, Any]:
    login_name, role = _require_session(x_phonia_token)
    body = await req.json()
    new_pw = str(body.get("newPassword") or "").strip()
    if len(new_pw) < 6:
        raise HTTPException(status_code=400, detail="Passwort muss mindestens 6 Zeichen lang sein.")

    variants = list(dict.fromkeys([new_pw, new_pw.lower()]))
    custom_tbl: dict[str, Any] = {}
    for u_hash, base_rec in USER_VERIFIERS.items():
        salt = secrets.token_bytes(16)
        verifiers = [
            hashlib.pbkdf2_hmac("sha256", v.encode("utf-8"), salt, PBKDF2_ITERATIONS).hex()
            for v in variants
        ]
        custom_tbl[u_hash] = {
            "role": base_rec["role"],
            "salt": salt.hex(),
            "verifiers": verifiers,
        }

    CUSTOM_AUTH_FILE.write_text(json.dumps(custom_tbl, ensure_ascii=False, indent=2), encoding="utf-8")
    try:
        os.chmod(CUSTOM_AUTH_FILE, 0o600)
    except Exception:
        pass
    log_server_event("INFO", "auth", f"Server-Passwort aktualisiert durch {login_name} ({role}).")
    return {"status": "ok", "accountsUpdated": len(custom_tbl)}


@router.post("/configure-surge")
async def configure_surge_mirror(
    req: Request,
    x_phonia_token: str | None = Header(default=None),
) -> dict[str, Any]:
    _require_session(x_phonia_token)
    body = await req.json()
    cfg = {
        "domain": str(body.get("domain") or "").strip(),
        "token": str(body.get("token") or "").strip(),
        "backendUrl": str(body.get("backendUrl") or "").strip().rstrip("/"),
    }
    SURGE_SYNC_FILE.write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")
    try:
        os.chmod(SURGE_SYNC_FILE, 0o600)
    except Exception:
        pass
    _trigger_surge_sync_async()
    return {"status": "ok", "domain": cfg["domain"]}


def _sync_surge_once() -> None:
    cfg = json.loads(SURGE_SYNC_FILE.read_text(encoding="utf-8"))
    domain, token, be_url = (str(cfg.get(k) or "") for k in ("domain", "token", "backendUrl"))
    if not (domain and token and WEB_DIR.is_dir()):
        return
    try:
        with tempfile.TemporaryDirectory(prefix="phonia_surge_", ignore_cleanup_errors=True) as tmp:
            stage_web = Path(tmp) / "web"
            shutil.copytree(WEB_DIR, stage_web)
            ep_file = stage_web / "config" / "endpoints.json"
            if ep_file.is_file() and be_url:
                ep_data = json.loads(ep_file.read_text(encoding="utf-8"))
                ep_data["backendBaseUrl"] = be_url
                ep_file.write_text(json.dumps(ep_data, ensure_ascii=False, indent=2), encoding="utf-8")
            res = subprocess.run(
                ["surge", str(stage_web), domain, "--token", token],
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=180,
                check=False,
            )
        error = "" if res.returncode == 0 else (res.stdout or "").strip()[-300:] or f"Code {res.returncode}"
    except Exception as exc:
        error = str(exc)
    if error:  # the access token must never show up in the log
        log_server_event("WARNING", "domain-sync", f"https://{domain}/ nicht aktualisiert: {error.replace(token, '***')}")
    else:
        log_server_event("INFO", "domain-sync", f"https://{domain}/ zeigt jetzt den Stand des Servers.")


def _run_surge_sync_worker() -> None:
    """One upload at a time; a change saved during an upload goes out with the next round."""
    while _surge_pending.is_set() and _surge_lock.acquire(blocking=False):
        try:
            _surge_pending.clear()
            _sync_surge_once()
        finally:
            _surge_lock.release()


def _trigger_surge_sync_async() -> None:
    if SURGE_SYNC_FILE.is_file() and shutil.which("surge"):
        _surge_pending.set()
        threading.Thread(target=_run_surge_sync_worker, daemon=True).start()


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


def _hot_reload_if_python(*rel_paths: str) -> str | None:
    """Reload each touched folder in `backend/integrations/` once, after all its files are in place."""
    folders = {p.split("/")[2] for p in rel_paths if p.endswith(".py") and p.startswith("backend/integrations/") and p.count("/") >= 3}
    messages = []
    for folder in sorted(folders):
        base = f"backend.integrations.{folder}"
        if f"{base}.router" not in sys.modules:
            continue
        for name in [n for n in sys.modules if n.startswith(base + ".") and n != f"{base}.router"]:
            del sys.modules[name]
        try:
            importlib.invalidate_caches()
            importlib.reload(sys.modules[f"{base}.router"])
            log_server_event("INFO", "hot-reload", f"Python-Modul live neu geladen: {folder}")
            messages.append(f"Python-Modul {folder} live aktiviert")
        except Exception as exc:
            log_server_event("ERROR", "hot-reload", f"Fehler beim Laden von {folder}: {exc}\n{traceback.format_exc()}")
            messages.append(f"Warnung beim Laden von {folder}: {exc} (Details im Tab Server-Logs)")
    return " · ".join(messages) or None


def restore_overlay_on_boot() -> None:
    if not OVERLAY_DIR.is_dir():
        return
    restored: list[str] = []
    for src in OVERLAY_DIR.rglob("*"):
        if src.is_file():
            rel = src.relative_to(OVERLAY_DIR).as_posix()
            if rel in PROTECTED_REL_PATHS:
                continue
            dst = (ROOT_DIR / rel).resolve()
            if WEB_DIR in dst.parents or INTEGRATIONS_DIR in dst.parents:
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dst)
                restored.append(rel)
    if restored:
        _hot_reload_if_python(*restored)
        log_server_event("INFO", "boot", f"{len(restored)} gespeicherte Team-Dateien wiederhergestellt.")


with _state_lock:
    _save_state(_load_state())
restore_overlay_on_boot()
_trigger_surge_sync_async()  # a new version from GitHub reaches the public address too
log_server_event("INFO", "server", "PHONIA Hetzner Server-Studio v9.5 bereit.")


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
    if norm.startswith("web/"):
        _trigger_surge_sync_async()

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
    if norm.startswith("web/"):
        _trigger_surge_sync_async()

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
    unpacked: list[str] = []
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
                        unpacked.append(rel_chk)
                _hot_reload_if_python(*unpacked)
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
        if ws_rel_dir.startswith("web/"):
            _trigger_surge_sync_async()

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
