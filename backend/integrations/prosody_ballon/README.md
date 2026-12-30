# Modul 2: Ballonfahrt · Tonhöhe & Prosodie (`web/js/ballon.js` & `POST /v1/prosody`)

Dieser Bereich gehört zum Teilprojekt **Tonhöhe / Prosodie / Ballonfahrt**.

## Wo liegt was?

1. **Live-Flug im Browser (30 FPS):**
   - [`web/ballon.html`](../../../web/ballon.html) und [`web/js/ballon.js`](../../../web/js/ballon.js)
   - [`web/js/adapters/prosody_ballon.js`](../../../web/js/adapters/prosody_ballon.js)
   - Änderungen an der Flugkurve, Kalibrierung oder Darstellung können direkt in `web/js/ballon.js` oder `web/js/phonia_config.json` (`ballon.stages`) gemacht werden.

2. **Python-/Praat-Auswertung nach dem Flug (`POST /v1/prosody`):**
   - Entweder eigenen Python-Code direkt in `custom_prosody_hook(...)` in [`router.py`](router.py) einsetzen (`praat-parselmouth` ist bereits vorinstalliert) und in [`web/config/endpoints.json`](../../../web/config/endpoints.json) `"mode": "backend_post"` setzen.
   - Oder die URL eines externen Servers unter `modules.prosody_ballon.url` in `web/config/endpoints.json` eintragen.
