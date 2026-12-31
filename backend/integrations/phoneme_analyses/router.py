"""Isolated Integration Module 1: Phoneme / GOP / Similarity Analysis (`POST /v1/analyses`).

Implements the Section 5 contract for:
- Brücke bauen (Phase 2)
- Hüpfpfad
- Satz-Puzzle

Plug-in modes (checked in order):
1. `PHONIA_ANALYSES_URL` env var -> transparent HTTP proxy to external model server.
2. Drop the team package `sprachanalyse/` into this folder (ZIP upload in the team portal, or set `PHONIA_UEBERGABE_DIR`)
   -> `worker.py` runs `sprachanalyse.analysiere(datei, text)` in its own process (Wav2Vec2 CommonPhone + GOP).
3. Built-in acoustic baseline -> validates 16 kHz WAV (silence, too_quiet, clipped) and returns `mode: "simulation"`.
   Also used while the package is still loading or if it reports an error (see the server log in the team portal).
"""
from __future__ import annotations

import io
import json
import os
import queue
import re
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import soundfile as sf
from fastapi import APIRouter, File, Form, UploadFile
from starlette.concurrency import run_in_threadpool

HERE = Path(__file__).resolve().parent
router = APIRouter(tags=["phoneme_analyses"])
WARMUP_WAV = HERE.parents[2] / "web" / "samples" / "tasche.wav"
ANSWER_WITHIN_S = 7.0  # the exercises wait 8 s
MIN_FREE_GB = 2.0  # CommonPhone needs about 1.9 GB

PHONEME_CLUSTERS = [
    {"a", "aː", "ɐ"},
    {"eː", "ɛ", "ɛː", "ə"},
    {"iː", "ɪ"},
    {"oː", "ɔ"},
    {"uː", "ʊ"},
    {"yː", "ʏ"},
    {"øː", "œ"},
    {"ç", "x", "χ"},
    {"ʁ", "r", "ɐ"},
    {"s", "z"},
]

PHONEME_HINTS = {
    "ʃ": "Runde die Lippen beim sch leicht nach vorn.",
    "s": "Lass die Lippen beim s flach und die Zunge hinter den Zähnen.",
    "yː": "Schiebe die Lippen für das lange ü rund nach vorn.",
    "ʏ": "Runde die Lippen für das kurze ü.",
    "øː": "Runde die Lippen ruhig für das lange ö.",
    "œ": "Runde die Lippen leicht für das ö.",
    "uː": "Forme für das u deutlich runde Lippen.",
    "p": "Schließe beide Lippen kurz für das p.",
    "b": "Schließe beide Lippen weich für das b.",
    "f": "Lege die Unterlippe leicht an die oberen Zähne für das f.",
    "k": "Bilde das k kurz hinten am Gaumen.",
}


def _discover_sprachanalyse_dir() -> Path | None:
    env_dir = (os.environ.get("PHONIA_UEBERGABE_DIR") or "").strip()
    candidates = [Path(env_dir)] if env_dir else []
    candidates.append(HERE)
    candidates += sorted(p.parent.parent for depth in ("*", "*/*") for p in HERE.glob(f"{depth}/sprachanalyse/__init__.py"))
    for p in candidates:
        if (p / "sprachanalyse" / "__init__.py").is_file():
            return p.resolve()
    return None


def _log(level: str, message: str) -> None:
    from backend.team_hub import log_server_event

    log_server_event(level, "sprachanalyse", message)


def _free_memory_gb() -> float | None:
    try:
        for line in Path("/proc/meminfo").read_text().splitlines():
            if line.startswith("MemAvailable:"):
                return int(line.split()[1]) / 1048576
    except OSError:
        pass
    return None


class _ModelProcess:
    """Keeps one `worker.py` process with the loaded model. States: aus, laedt, bereit, fehler."""

    def __init__(self) -> None:
        self.state = "aus"
        self._proc: subprocess.Popen | None = None
        self._waiting: dict[str, queue.Queue] = {}
        self._write_lock = threading.Lock()
        self._crashes = 0
        self._timeouts = 0
        self._stopped = False

    def start(self, pkg_dir: Path) -> None:
        self.state = "laedt"
        threading.Thread(target=self._run, args=(pkg_dir,), daemon=True).start()

    def stop(self) -> None:
        self._stopped = True
        self.state = "aus"
        if self._proc:
            self._proc.kill()

    def _run(self, pkg_dir: Path) -> None:
        while not self._stopped and self._crashes < 3:
            reason = self._run_once(pkg_dir)
            if self._stopped:
                return
            self._crashes += 1
            self.state = "fehler" if self._crashes >= 3 or reason.startswith("!") else "laedt"
            _log("ERROR", f"Paket sprachanalyse: {reason.lstrip('!')} Die Übungen laufen so lange als Simulation.")
            if self.state == "fehler":
                return

    def _run_once(self, pkg_dir: Path) -> str:
        free = _free_memory_gb()
        if free is not None and free < MIN_FREE_GB:
            return f"!Zu wenig Arbeitsspeicher frei ({free:.1f} GB, nötig sind etwa {MIN_FREE_GB:.0f} GB)."
        cache = Path(os.environ.get("PHONIA_DATA_DIR") or tempfile.gettempdir()) / "modell_cache"
        cache.mkdir(parents=True, exist_ok=True)
        env = {**os.environ, "PYTHONUTF8": "1", "PYTHONDONTWRITEBYTECODE": "1", "TOKENIZERS_PARALLELISM": "false"}
        env.setdefault("HF_HOME", str(cache / "huggingface"))  # models survive a new container
        if os.name != "nt":
            env["HOME"] = str(cache)
        _log("INFO", "Paket sprachanalyse wird geladen (beim ersten Mal mit Modell-Download, etwa 1,3 GB).")
        proc = subprocess.Popen(
            [sys.executable, "-u", str(HERE / "worker.py"), str(pkg_dir), str(WARMUP_WAV)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace", env=env,
        )
        self._proc = proc
        if self._stopped:
            proc.kill()
        last_lines: list[str] = []

        def drain() -> None:
            for line in proc.stderr:
                last_lines.append(line.rstrip())
                del last_lines[:-12]

        threading.Thread(target=drain, daemon=True).start()
        for line in proc.stdout:
            msg = json.loads(line)
            if msg.get("ready") is False:
                proc.wait(timeout=20)
                return f"!{msg.get('error')}\n" + "\n".join(last_lines)
            if msg.get("ready"):
                self.state = "bereit"
                _log("INFO", "Paket sprachanalyse ist aktiv. Die Übungen nutzen jetzt die echte Auswertung.")
                continue
            self._crashes = self._timeouts = 0
            box = self._waiting.get(msg.get("id"))
            if box:
                box.put(msg)
        code = proc.wait()
        self.state = "laedt"
        for box in list(self._waiting.values()):
            box.put({})
        return f"Prozess beendet (Code {code}, bei -9 fehlte Arbeitsspeicher).\n" + "\n".join(last_lines)

    def ask(self, path: Path, text: str) -> dict[str, Any] | None:
        """Result of `analysiere`, or None if the model is not ready, busy, failed or took too long."""
        if self.state != "bereit" or len(self._waiting) >= 4:
            return None
        job_id, box = uuid.uuid4().hex, queue.Queue()
        self._waiting[job_id] = box
        try:
            with self._write_lock:
                self._proc.stdin.write(json.dumps({"id": job_id, "path": str(path), "text": text}) + "\n")
                self._proc.stdin.flush()
            answer = box.get(timeout=ANSWER_WITHIN_S)
        except queue.Empty:
            self._timeouts += 1
            _log("ERROR", f"Auswertung von „{text}“ dauerte länger als {ANSWER_WITHIN_S:.0f} s.")
            if self._timeouts >= 3:
                self._timeouts = 0
                self.state = "laedt"
                self._proc.kill()  # `_run` starts it again
            return None
        except (OSError, ValueError):
            return None
        finally:
            self._waiting.pop(job_id, None)
        if answer.get("error"):
            _log("ERROR", f"Paket sprachanalyse bei „{text}“: {answer['error']}")
        return answer.get("result")


if "_model" in globals():
    _model.stop()  # hot reload after an edit or upload: start again with the new files
_model = _ModelProcess()
if not (os.environ.get("PHONIA_ANALYSES_URL") or "").strip():
    _pkg = _discover_sprachanalyse_dir()
    if _pkg is not None:
        _model.start(_pkg)


def phoneme_status() -> dict[str, Any]:
    return {
        "endpoint": "/v1/analyses",
        "proxy_url": bool((os.environ.get("PHONIA_ANALYSES_URL") or "").strip()),
        "sprachanalyse_embedded": _model.state == "bereit",
        "sprachanalyse_state": _model.state,
    }


def phoneme_similarity(target: str, recognized: str | None) -> float:
    if not recognized:
        return 0.0
    t, r = target.strip(), recognized.strip()
    if t == r:
        return 1.0
    for grp in PHONEME_CLUSTERS:
        if t in grp and r in grp:
            return 0.95
    for grp, sim in (({"s", "z", "ʃ", "ç"}, 0.35), ({"p", "b", "m"}, 0.55), ({"t", "d", "n"}, 0.55), ({"k", "ɡ"}, 0.6)):
        if t in grp and r in grp:
            return sim
    return 0.1


def _run_embedded_sprachanalyse(audio_bytes: bytes, filename: str, target_text: str) -> dict[str, Any] | None:
    if _model.state != "bereit":
        return None
    suffix = Path(filename).suffix or ".wav"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(audio_bytes)
        tmp_path = Path(tmp.name)
    try:
        return _model.ask(tmp_path, target_text)
    finally:
        tmp_path.unlink(missing_ok=True)


def _map_sprachanalyse_output(req_id: str, raw: dict[str, Any], target_text: str, target_type: str, duration_s: float) -> dict[str, Any]:
    gop_block = raw.get("gop") or {}
    gop_words = gop_block.get("woerter") or []
    all_phones = gop_block.get("laute") or []
    words_out: list[dict[str, Any]] = []
    worst_ph = None
    worst_score = 2.0

    for gw in gop_words:
        wnr = gw.get("wort_nr")
        w_phones = [r for r in all_phones if isinstance(r, dict) and r.get("wort_nr") == wnr]
        ph_list = []
        for pl in w_phones:
            tgt = str(pl.get("soll_laut") or "")
            p_soll = float(pl.get("p_soll") if pl.get("p_soll") is not None else 0.7)
            gop_val = float(pl.get("gop_sf") if pl.get("gop_sf") is not None else np.log(max(1e-4, p_soll)))
            rival = pl.get("bester_konkurrent")
            rec = tgt if p_soll >= 0.5 else (None if rival == "(fehlt)" else str(rival or tgt))
            sim = phoneme_similarity(tgt, rec)
            ph_score = round(float(np.clip(max(p_soll, sim * 0.75 + p_soll * 0.25), 0.0, 1.0)), 2)
            ph_list.append({"target": tgt, "recognized": rec, "gop": round(gop_val, 2), "score": ph_score})
            if ph_score < worst_score and tgt:
                worst_score = ph_score
                worst_ph = tgt
        w_sc = round(float(np.mean([p["score"] for p in ph_list])) if ph_list else float(gw.get("p_soll_mittel") or 0.75), 2)
        words_out.append({"text": str(gw.get("wort") or target_text), "score": w_sc, "phonemes": ph_list})

    if not words_out:
        p_mean = float(((gop_block.get("gesamt") or {}).get("p_soll_mittel")) or 0.75)
        words_out.append({"text": target_text, "score": round(p_mean, 2), "phonemes": []})

    overall = round(float(np.mean([w["score"] for w in words_out])), 2)
    per_100 = ((raw.get("aussprache") or {}).get("kennzahlen") or {}).get("abweichungen_je_100_sollaute")
    per_num = round(float(per_100) / 100.0, 3) if isinstance(per_100, (int, float)) else round(max(0.0, 1.0 - overall), 2)
    reliable = True if target_type != "phoneme" else (duration_s >= 0.45)
    hint = {"phoneme": worst_ph, "text": PHONEME_HINTS.get(worst_ph, f"Achte besonders auf den Laut „{worst_ph}“.")} if (overall < 0.85 and worst_ph) else None

    return {
        "requestId": req_id,
        "mode": "live",
        "status": "ok",
        "reliable": reliable,
        "score": overall,
        "per": per_num,
        "words": words_out,
        "hint": hint,
    }


def _baseline_acoustic_analysis(req_id: str, x: np.ndarray, sr: int, rms_db: float, target_text: str, target_type: str) -> dict[str, Any]:
    energy_factor = float(np.clip((rms_db + 38.0) / 18.0, 0.0, 1.0))
    base_score = round(0.68 + 0.24 * energy_factor, 2)
    raw_words = [w.strip(".,!?") for w in target_text.split() if w.strip(".,!?")] or ["Laut"]
    words_out = []
    for w in raw_words:
        tokens = re.findall(r"sch|ch|pf|au|ei|eu|äu|[a-zäöüß]", w.lower()) or ["a"]
        ph_list = [{"target": t, "recognized": t, "gop": round(base_score * 4.2 - 4.3, 2), "score": base_score} for t in tokens]
        words_out.append({"text": w, "score": base_score, "phonemes": ph_list})
    reliable = True if target_type != "phoneme" else (len(x) >= int(sr * 0.45))
    return {
        "requestId": req_id,
        "mode": "simulation",
        "status": "ok",
        "reliable": reliable,
        "score": base_score,
        "per": round(max(0.0, (1.0 - base_score) * 0.7), 2),
        "words": words_out,
        "hint": None,
    }


def evaluate_analyses_sync(audio_bytes: bytes, filename: str, req_obj: dict[str, Any]) -> dict[str, Any]:
    req_id = "srv-" + uuid.uuid4().hex[:8]
    try:
        x, sr = sf.read(io.BytesIO(audio_bytes))
    except Exception:
        return {"requestId": req_id, "status": "error", "reliable": False, "score": None, "per": None, "words": [], "hint": None}

    if x.ndim > 1:
        x = x.mean(axis=1)
    if len(x) < int(sr * 0.16):
        return {"requestId": req_id, "status": "no_speech", "reliable": False, "score": None, "per": None, "words": [], "hint": None}

    peak = float(np.max(np.abs(x)))
    rms_db = float(10.0 * np.log10(max(1e-10, float(np.mean(x * x)))))
    if peak >= 0.992:
        return {"requestId": req_id, "status": "clipped", "reliable": False, "score": None, "per": None, "words": [], "hint": None}
    if rms_db < -54.0:
        return {"requestId": req_id, "status": "no_speech", "reliable": False, "score": None, "per": None, "words": [], "hint": None}
    if rms_db < -45.0:
        return {"requestId": req_id, "status": "too_quiet", "reliable": False, "score": None, "per": None, "words": [], "hint": None}

    target_text = str(req_obj.get("targetText") or "").strip()
    target_type = str(req_obj.get("targetType") or "word")
    raw = _run_embedded_sprachanalyse(audio_bytes, filename, target_text)
    if raw and raw.get("gop"):
        return _map_sprachanalyse_output(req_id, raw, target_text, target_type, len(x) / float(sr))

    return _baseline_acoustic_analysis(req_id, x, sr, rms_db, target_text, target_type)


@router.post("/v1/analyses")
async def post_v1_analyses(audio: UploadFile = File(...), request: str = Form("{}")) -> dict[str, Any]:
    raw_bytes = await audio.read()
    proxy_url = (os.environ.get("PHONIA_ANALYSES_URL") or "").strip()
    if proxy_url:
        target = proxy_url if proxy_url.endswith("/v1/analyses") else proxy_url.rstrip("/") + "/v1/analyses"
        try:
            async with httpx.AsyncClient(timeout=ANSWER_WITHIN_S) as client:
                resp = await client.post(
                    target,
                    data={"request": request},
                    files={"audio": (audio.filename or "aufnahme_16k.wav", raw_bytes, audio.content_type or "audio/wav")},
                )
            resp.raise_for_status()
            return resp.json()
        except Exception as exc:
            _log("ERROR", f"Externer Dienst antwortet nicht ({type(exc).__name__}). Die Übungen laufen so lange als Simulation.")

    try:
        req_obj = json.loads(request) if request else {}
    except json.JSONDecodeError:
        req_obj = {}
    return await run_in_threadpool(evaluate_analyses_sync, raw_bytes, audio.filename or "aufnahme_16k.wav", req_obj)
