# Modul 3: Fotomodul · Mundkinematik & Forced Alignment (`web/fotomodul.html` & `POST /v1/fotomodul`)

Dieser Bereich gehört zum Teilprojekt **Mundbewegung / Face Landmarks / Forced Alignment** im Fotomodul.

## Ablauf (Video-Upload -> Ergebnisvideo mit Ampelfeedback)

1. **Frontend im Dorf:**
   - [`web/fotomodul.html`](../../../web/fotomodul.html) und [`web/js/fotomodul.js`](../../../web/js/fotomodul.js)
   - [`web/js/adapters/mouth_fotomodul.js`](../../../web/js/adapters/mouth_fotomodul.js)
   - Nimmt ein Video (MP4/MOV vom Smartphone oder 3-Sekunden-Kameraaufnahme) sowie den bekannten `targetText` entgegen und spielt das zurückgegebene `resultVideoUrl` synchron zu anklickbaren Grün/Gelb/Rot-Zeitabschnitten (`segments`) ab.

2. **Anbindung eurer Pipeline (2 Optionen):**
   - **Option A (Externer Server):** URL in [`web/config/endpoints.json`](../../../web/config/endpoints.json) unter `modules.mouth_fotomodul.url` eintragen.
   - **Option B (Direkt im Container):** Eure Forced-Alignment- und Face-Landmarks-Funktion in `custom_mouth_pipeline(video_path, wav_path, target_text)` in [`router.py`](router.py) einsetzen (`ffmpeg` extrahiert `wav_path` bereits automatisch als 16-kHz-Mono-WAV; `mediapipe` und `opencv-python-headless` können in [`backend/requirements.txt`](../../requirements.txt) aktiviert werden).
