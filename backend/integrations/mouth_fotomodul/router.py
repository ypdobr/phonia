"""Isolated Integration Module 3: Fotomodul (`POST /v1/fotomodul`).

Pipeline:
  Video-Upload (MP4/MOV/WebM + `targetText` + `exerciseId`)
    -> Transient audio extraction via ffmpeg (16 kHz mono WAV)
    -> Drop-in hook `custom_mouth_pipeline(...)` (e.g. SpeechAPI_v2 Forced Alignment + Face Landmarks)
    -> Raw uploaded video is deleted immediately after processing (zero permanent storage of user videos).
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import tempfile
import time
import traceback
import uuid
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import soundfile as sf
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool

router = APIRouter(tags=["mouth_fotomodul"])
VIDEO_STORE = Path(tempfile.gettempdir()) / "phonia_fotomodul_annotated"
VIDEO_STORE.mkdir(parents=True, exist_ok=True)


def custom_mouth_pipeline(
    video_path: Path,
    wav_path: Path | None,
    target_text: str,
    exercise_id: str = "",
) -> dict[str, Any] | None:
    """DROP-IN HOOK FOR FORCED ALIGNMENT + FACE LANDMARKS PIPELINE (e.g. SpeechAPI_v2):
    - `video_path`: transient uploaded MP4/MOV/WebM file (auto-deleted right after this function returns)
    - `wav_path`: extracted 16 kHz mono WAV file
    - `target_text`: spoken exercise text (e.g. "Kasse – Gasse")
    - `exercise_id`: exercise identifier (e.g. "kasse_gasse")

    If your pipeline renders an annotated landmark video, write it to `VIDEO_STORE / f"{out_id}.mp4"` and return:
    `{
        "mode": "live_pipeline",
        "resultVideoUrl": f"/v1/fotomodul/videos/{out_id}.mp4",
        "targetText": target_text,
        "exerciseId": exercise_id,
        "summary": "...",
        "segments": [{"startSec": 0.0, "endSec": 0.8, "word": "Kasse", "phoneme": "s", "status": "gruen", "mouthHint": "..."}]
    }`
    Return `None` to use the built-in transient simulation preview below.
    """
    return None


def _purge_expired_annotated_videos(max_age_sec: int = 300) -> None:
    now = time.time()
    for f in VIDEO_STORE.glob("*.*"):
        try:
            if now - f.stat().st_mtime > max_age_sec:
                f.unlink(missing_ok=True)
        except Exception:
            pass


def _extract_wav_16k(video_path: Path) -> Path | None:
    if not shutil.which("ffmpeg"):
        return None
    wav_out = video_path.with_suffix(".16k.wav")
    cmd = ["ffmpeg", "-y", "-i", str(video_path), "-vn", "-ac", "1", "-ar", "16000", str(wav_out)]
    res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
    return wav_out if (res.returncode == 0 and wav_out.is_file()) else None


def _process_video_sync(raw_bytes: bytes, orig_name: str, target_text: str, exercise_id: str) -> dict[str, Any]:
    _purge_expired_annotated_videos()
    ext = Path(orig_name).suffix.lower() or ".mp4"
    if ext not in (".mp4", ".mov", ".webm", ".m4v"):
        ext = ".mp4"
    tmp_video = Path(tempfile.gettempdir()) / f"phonia_raw_{uuid.uuid4().hex}{ext}"
    tmp_video.write_bytes(raw_bytes)
    wav_path = _extract_wav_16k(tmp_video)

    try:
        plugin_error = None
        try:
            custom_res = custom_mouth_pipeline(tmp_video, wav_path, target_text, exercise_id)
        except Exception:
            from backend.team_hub import log_server_event

            log_server_event("ERROR", "mouth_fotomodul", f"custom_mouth_pipeline:\n{traceback.format_exc()}")
            custom_res, plugin_error = None, "Eigenes Modul meldet einen Fehler, siehe Server-Logs."
        if custom_res is not None:
            return custom_res

        duration_s = 3.0
        onset_s = 0.15
        offset_s = 2.85
        if wav_path and wav_path.is_file():
            try:
                x, sr = sf.read(str(wav_path))
                if x.ndim > 1:
                    x = x.mean(axis=1)
                duration_s = max(0.6, len(x) / float(sr))
                win = max(1, int(sr * 0.04))
                env = np.sqrt(np.convolve(x * x, np.ones(win) / win, mode="same"))
                thr = max(0.01, float(np.max(env)) * 0.18)
                active = np.where(env >= thr)[0]
                if len(active) > 2:
                    onset_s = round(float(active[0]) / sr, 2)
                    offset_s = round(min(duration_s, float(active[-1]) / sr + 0.05), 2)
            except Exception:
                pass

        words = [w for w in re.split(r"\s+", target_text.strip()) if w and w not in ("–", "-")] or ["Kasse", "Gasse"]
        span = max(0.4, offset_s - onset_s)
        step = span / len(words)
        segments = []
        for idx, raw_w in enumerate(words):
            clean = raw_w.strip(".,!?")
            has_round = bool(re.search(r"[üöäÜÖÄ]|sch|Sch", clean))
            status = "gelb" if idx == len(words) - 1 else "gruen"
            segments.append(
                {
                    "startSec": round(onset_s + idx * step, 2),
                    "endSec": round(onset_s + (idx + 1) * step, 2),
                    "word": clean,
                    "phoneme": "yː / øː" if has_round else ("s" if "ss" in clean.lower() else "a / eː"),
                    "status": status,
                    "mouthHint": (
                        "Simulation: Zeitabschnitt aus Audiospur bestimmt (Farben sind Testdaten bis Mundkinematik-Dienst verbunden ist)."
                        if status == "gruen"
                        else f"Simulation bei „{clean}“: Beispiel-Hinweis (Farben sind Testdaten)."
                    ),
                }
            )

        return {
            "mode": "simulation",
            "resultVideoUrl": None,
            "targetText": target_text,
            "exerciseId": exercise_id,
            "summary": "Simulation aktiv (hochgeladenes Video wurde nach der Zeitgrenzen-Extraktion sofort vom Server gelöscht).",
            "segments": segments,
            **({"pluginError": plugin_error} if plugin_error else {}),
        }
    finally:
        tmp_video.unlink(missing_ok=True)
        if wav_path:
            wav_path.unlink(missing_ok=True)


@router.get("/v1/fotomodul/videos/{filename}")
def get_result_video(filename: str):
    _purge_expired_annotated_videos()
    safe_name = Path(filename).name
    target = VIDEO_STORE / safe_name
    if not target.is_file():
        raise HTTPException(status_code=404, detail="Ergebnisvideo nicht gefunden oder bereits gelöscht.")
    return FileResponse(str(target))


@router.post("/v1/fotomodul")
async def post_v1_fotomodul(
    video: UploadFile = File(...),
    targetText: str = Form("Kasse – Gasse"),
    exerciseId: str = Form("kasse_gasse"),
) -> dict[str, Any]:
    raw_bytes = await video.read()
    proxy_url = (os.environ.get("PHONIA_FOTOMODUL_URL") or "").strip()
    if proxy_url:
        target = proxy_url if proxy_url.endswith("/v1/fotomodul") else proxy_url.rstrip("/") + "/v1/fotomodul"
        try:
            async with httpx.AsyncClient(timeout=35.0) as client:
                resp = await client.post(
                    target,
                    data={"targetText": targetText, "exerciseId": exerciseId},
                    files={"video": (video.filename or "aufnahme.mp4", raw_bytes, video.content_type or "video/mp4")},
                )
            resp.raise_for_status()
            return resp.json()
        except Exception as exc:
            from backend.team_hub import log_server_event

            log_server_event("ERROR", "mouth_fotomodul", f"Externer Dienst antwortet nicht ({type(exc).__name__}), es läuft die Simulation.")

    return await run_in_threadpool(_process_video_sync, raw_bytes, video.filename or "aufnahme.mp4", targetText, exerciseId)
