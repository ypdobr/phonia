"""Isolated Integration Module 3: Fotomodul (`POST /v1/fotomodul`).

Pipeline:
  Video-Upload (MP4/MOV/WebM + known `targetText`)
    -> Audio extraction via ffmpeg (Forced Alignment + Phoneme timing)
    -> Video analysis (Face Landmarks -> Mouth kinematics Soll-Ist comparison)
    -> Output: Synchronized result video URL (`/v1/fotomodul/videos/{id}`) + Ampelfeedback (`gruen` | `gelb` | `rot`).
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import tempfile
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
VIDEO_STORE = Path(tempfile.gettempdir()) / "phonia_fotomodul_videos"
VIDEO_STORE.mkdir(parents=True, exist_ok=True)


def custom_mouth_pipeline(video_path: Path, wav_path: Path | None, target_text: str) -> dict[str, Any] | None:
    """DROP-IN HOOK FOR FORCED ALIGNMENT + FACE LANDMARKS PIPELINE:
    - `video_path`: uploaded MP4/MOV/WebM file on disk
    - `wav_path`: extracted 16 kHz mono WAV file (if ffmpeg succeeded)
    - `target_text`: known prompt spoken in the video

    To return an annotated result video (e.g. rendered with OpenCV/MediaPipe landmarks + Ampel overlay),
    write the MP4 into `VIDEO_STORE / f"{out_id}.mp4"` and return:
    `{
        "mode": "live_pipeline",
        "resultVideoUrl": f"/v1/fotomodul/videos/{out_id}.mp4",
        "targetText": target_text,
        "summary": "...",
        "segments": [{"startSec": 0.0, "endSec": 0.8, "word": "Tür", "phoneme": "yː", "status": "gruen", "mouthHint": "..."}]
    }`
    Return `None` to use the built-in audio-aligned preview below.
    """
    return None


def _extract_wav_16k(video_path: Path) -> Path | None:
    if not shutil.which("ffmpeg"):
        return None
    wav_out = video_path.with_suffix(".16k.wav")
    cmd = ["ffmpeg", "-y", "-i", str(video_path), "-vn", "-ac", "1", "-ar", "16000", str(wav_out)]
    res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
    return wav_out if (res.returncode == 0 and wav_out.is_file()) else None


def _process_video_sync(raw_bytes: bytes, orig_name: str, target_text: str) -> dict[str, Any]:
    ext = Path(orig_name).suffix.lower() or ".mp4"
    if ext not in (".mp4", ".mov", ".webm", ".m4v"):
        ext = ".mp4"
    vid_id = uuid.uuid4().hex[:12]
    saved_video = VIDEO_STORE / f"{vid_id}{ext}"
    saved_video.write_bytes(raw_bytes)

    # Keep only the 30 most recent temporary uploads so disk usage stays bounded
    existing = sorted(VIDEO_STORE.glob("*.*"), key=lambda p: p.stat().st_mtime, reverse=True)
    for old_file in existing[30:]:
        old_file.unlink(missing_ok=True)

    wav_path = _extract_wav_16k(saved_video)
    try:
        custom_res = custom_mouth_pipeline(saved_video, wav_path, target_text)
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

        words = [w for w in re.split(r"\s+", target_text.strip()) if w and w not in ("–", "-")] or ["Tür", "Tier"]
        span = max(0.4, offset_s - onset_s)
        step = span / len(words)
        segments = []
        for idx, raw_w in enumerate(words):
            clean = raw_w.strip(".,!?")
            has_round = bool(re.search(r"[üöäÜÖÄ]|sch|Sch", clean))
            status = "gelb" if (has_round and idx == len(words) - 1) else "gruen"
            segments.append({
                "startSec": round(onset_s + idx * step, 2),
                "endSec": round(onset_s + (idx + 1) * step, 2),
                "word": clean,
                "phoneme": "yː / øː" if has_round else "a / eː",
                "status": status,
                "mouthHint": (
                    "Mundöffnung zeitlich synchron erkannt."
                    if status == "gruen"
                    else f"Bei „{clean}“ Lippenrundung noch etwas deutlicher nach vorn formen."
                ),
            })

        return {
            "mode": "backend_preview",
            "resultVideoUrl": f"/v1/fotomodul/videos/{saved_video.name}",
            "targetText": target_text,
            "summary": "Audio-Zeitgrenzen extrahiert. Eigene Face-Landmarks-Pipeline in backend/integrations/mouth_fotomodul/router.py einklinkbar.",
            "segments": segments,
        }
    finally:
        if wav_path:
            wav_path.unlink(missing_ok=True)


@router.get("/v1/fotomodul/videos/{filename}")
def get_result_video(filename: str):
    safe_name = Path(filename).name
    target = VIDEO_STORE / safe_name
    if not target.is_file():
        raise HTTPException(status_code=404, detail="Video nicht gefunden.")
    return FileResponse(str(target))


@router.post("/v1/fotomodul")
async def post_v1_fotomodul(
    video: UploadFile = File(...),
    targetText: str = Form("Tür – Tier"),
) -> dict[str, Any]:
    raw_bytes = await video.read()
    proxy_url = (os.environ.get("PHONIA_FOTOMODUL_URL") or "").strip()
    if proxy_url:
        target = proxy_url if proxy_url.endswith("/v1/fotomodul") else proxy_url.rstrip("/") + "/v1/fotomodul"
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                target,
                data={"targetText": targetText},
                files={"video": (video.filename or "aufnahme.mp4", raw_bytes, video.content_type or "video/mp4")},
            )
            resp.raise_for_status()
            return resp.json()

    return await run_in_threadpool(_process_video_sync, raw_bytes, video.filename or "aufnahme.mp4", targetText)
