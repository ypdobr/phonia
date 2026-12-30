# Modul 1: Phonemerkennung, GOP & Ähnlichkeitstabelle (`POST /v1/analyses`)

Dieser Ordner gehört ausschließlich zum Teilprojekt **Phonemerkennung / GOP / Ähnlichkeitstabelle** (genutzt von **Brücke Phase 2**, **Hüpfpfad** und **Satz-Puzzle**).

## Zwei Wege zur Anbindung (ohne andere Module anzufassen)

### Weg A: Eigenen Server / eigenes Repo per URL anbinden (30 Sekunden)
1. Öffne auf GitHub [`web/config/endpoints.json`](../../../web/config/endpoints.json).
2. Trage unter `modules.phoneme_analyses.url` deine Server-Adresse ein (z. B. `"https://mein-analyse-server.example/v1/analyses"`).
3. Auf `main` committen — GitHub Actions aktualisiert das Live-Frontend automatisch.

### Weg B: `sprachanalyse`-Paket direkt hier in den Container legen
1. Kopiere den Ordner `sprachanalyse/` direkt in dieses Verzeichnis (`backend/integrations/phoneme_analyses/sprachanalyse/__init__.py`).
2. Kommentiere in [`backend/requirements.txt`](../../requirements.txt) `torch`, `torchaudio`, `transformers` und `panphon` ein.
3. `router.py` erkennt `sprachanalyse/` beim Start automatisch, führt `analysiere_datei(...)` thread-sicher aus und liefert das `AnalysisResponse`-JSON (`score`, `per`, `words`, `phonemes`, `hint`) zurück.
