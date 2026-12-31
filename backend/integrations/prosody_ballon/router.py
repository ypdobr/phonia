"""Isolated Integration Module 2: Ballonfahrt Pitch & Prosody (`POST /v1/prosody`).

By default, Ballonfahrt runs live in the browser (`web/js/ballon.js` + `web/js/voice.js`).
When `modules.prosody_ballon.mode` is set to `"backend_post"` (or `modules.prosody_ballon.url` is set in `web/config/endpoints.json`),
the recorded flight WAV is sent here for Python/Praat F0 & prosody evaluation.
"""
from __future__ import annotations

import io
import math
import os
import traceback
from typing import Any

import httpx
import numpy as np
import soundfile as sf
from fastapi import APIRouter, File, Form, UploadFile
from starlette.concurrency import run_in_threadpool

try:
    import parselmouth  # type: ignore
except Exception:
    parselmouth = None

router = APIRouter(tags=["prosody_ballon"])


def prosody_status() -> dict[str, Any]:
    return {
        "endpoint": "/v1/prosody",
        "parselmouth_available": parselmouth is not None,
        "proxy_url": bool((os.environ.get("PHONIA_PROSODY_URL") or "").strip()),
    }


def custom_prosody_hook(samples: np.ndarray, sr: int, target_text: str, curve: str, stage_id: str) -> dict[str, Any] | None:
    """DROP-IN HOOK FOR PROSODY / BALLONFAHRT PYTHON CODE:
    Return a custom dict here (e.g. `{"score": 0.84, "hint": "...", "contourHz": [...]}`) to override the default Praat evaluation.
    Return `None` to use the built-in Praat/Parselmouth F0 analysis below.
    """
    return None


def _evaluate_prosody_sync(audio_bytes: bytes, target_text: str, curve: str, stage_id: str) -> dict[str, Any]:
    x, sr = sf.read(io.BytesIO(audio_bytes))
    if x.ndim > 1:
        x = x.mean(axis=1)
    x = np.asarray(x, dtype=np.float64)

    try:
        override = custom_prosody_hook(x, sr, target_text, curve, stage_id)
    except Exception:
        from backend.team_hub import log_server_event

        log_server_event("ERROR", "prosody_ballon", f"custom_prosody_hook:\n{traceback.format_exc()}")
        override = None
    if override is not None:
        return override

    voiced_hz: list[float] = []
    if parselmouth is not None and len(x) > int(sr * 0.15):
        snd = parselmouth.Sound(x, sampling_frequency=float(sr))
        pitch = snd.to_pitch_ac(time_step=0.02, pitch_floor=65.0, pitch_ceiling=500.0)
        vals = pitch.selected_array["frequency"]
        voiced_hz = [round(float(v), 1) for v in vals if 65.0 <= float(v) <= 500.0]

    if len(voiced_hz) < 3:
        return {
            "status": "no_pitch",
            "stageId": stage_id,
            "curve": curve,
            "voicedFrames": len(voiced_hz),
            "hint": "Noch zu wenig stimmhafte Tonhöhe erkannt.",
        }

    arr = np.array(voiced_hz, dtype=np.float64)
    lo, med, hi = float(np.percentile(arr, 10)), float(np.median(arr)), float(np.percentile(arr, 90))
    span_st = round(12.0 * math.log2(max(hi, lo + 1.0) / max(lo, 1.0)), 2)

    first_half = float(np.median(arr[: max(1, len(arr) // 2)]))
    second_half = float(np.median(arr[max(1, len(arr) // 2) :]))
    delta_st = round(12.0 * math.log2(max(second_half, 1.0) / max(first_half, 1.0)), 2)

    if curve == "rise":
        hint = "Schöner Anstieg am Ende." if delta_st >= 1.5 else "Lass die Tonhöhe gegen Ende noch etwas deutlicher steigen."
    elif curve == "fall":
        hint = "Ruhiger Abfall am Satzende." if delta_st <= -1.2 else "Senke die Stimme am Satzende ruhig etwas ab."
    elif curve in ("hill", "peak_mid"):
        hint = "Guter Tonhöhenbogen." if span_st >= 3.0 else "Nutze ruhig einen etwas größeren Tonhöhenbogen."
    else:
        hint = "Sehr gleichmäßige Tonhöhe gehalten." if span_st <= 4.0 else "Versuche den Ton auf einer ruhigen Höhe zu halten."

    return {
        "status": "ok",
        "stageId": stage_id,
        "curve": curve,
        "targetText": target_text,
        "f0MedianHz": round(med, 1),
        "f0LowHz": round(lo, 1),
        "f0HighHz": round(hi, 1),
        "spanSemitones": span_st,
        "contourHz": voiced_hz[:250],
        "hint": hint,
    }


@router.post("/v1/prosody")
async def post_v1_prosody(
    audio: UploadFile = File(...),
    targetText: str = Form(""),
    curve: str = Form("flat"),
    stageId: str = Form(""),
) -> dict[str, Any]:
    raw_bytes = await audio.read()
    proxy_url = (os.environ.get("PHONIA_PROSODY_URL") or "").strip()
    if proxy_url:
        target = proxy_url if proxy_url.endswith("/v1/prosody") else proxy_url.rstrip("/") + "/v1/prosody"
        try:
            async with httpx.AsyncClient(timeout=9.0) as client:
                resp = await client.post(
                    target,
                    data={"targetText": targetText, "curve": curve, "stageId": stageId},
                    files={"audio": (audio.filename or "ballon_16k.wav", raw_bytes, "audio/wav")},
                )
            resp.raise_for_status()
            return resp.json()
        except Exception as exc:
            from backend.team_hub import log_server_event

            log_server_event("ERROR", "prosody_ballon", f"Externer Dienst antwortet nicht ({type(exc).__name__}), Auswertung läuft hier.")

    return await run_in_threadpool(_evaluate_prosody_sync, raw_bytes, targetText, curve, stageId)
