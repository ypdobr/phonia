---
title: PHONIA Dorf & Sprachtraining
sdk: docker
app_port: 7860
---

# PHONIA · Selbstbedienungs-Architektur (Dorf-GUI & Modulare Analyse-Backends)

- **Live-App auf deutschem Cloud-Server (HTTPS):** https://phonia.a7e97cfb.nip.io/
- **Direkt testen ohne Mikrofon (Beispielstimme):** https://phonia.a7e97cfb.nip.io/?demo
- **Geschütztes Team-Studio & Server-Login:** https://phonia.a7e97cfb.nip.io/team.html
- **Container-Image (automatisch gebaut bei jedem Push):** `ghcr.io/ypdobr/phonia:latest`

---

## Warum diese Struktur? (Kein Flaschenhals, getrennte Zuständigkeiten)

Dieses Repository ist so aufgebaut, dass **jedes Teilprojekt selbstständig** sowohl die Oberfläche (`web/`) anpassen als auch sein eigenes Analyse-Modell anbinden kann — direkt im Browser auf GitHub oder per `git push`, ohne auf eine einzelne Person warten zu müssen.

Bei jedem Commit auf `main` passiert vollautomatisch über [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):
1. JSON- und Qualitätsprüfung von `web/`.
2. Sofortiges Deployment von `web/` auf **GitHub Pages**.
3. Neubau und Veröffentlichung des Docker-Containers **`ghcr.io/ypdobr/phonia:latest`** (laufende Cloud-Server mit Watchtower ziehen das neue Image automatisch nach ~2 Minuten).

---

## Verzeichnisübersicht & Zuständigkeiten

```text
phonia/
├── web/                                        # Komplette Dorf-GUI (statisch & direkt im Browser editierbar)
│   ├── config/
│   │   └── endpoints.json                      # ZENTRALE SCHALTZENTRALE für alle Backend-URLs & Modultoggles
│   ├── js/
│   │   ├── phonia_config.json                  # Schwellenwerte, dBFS-Grenzen, Korpora, Übungsparameter
│   │   └── adapters/                           # Isolierte Frontend-Adapter pro Teilprojekt:
│   │       ├── phoneme_analyses.js             # -> POST /v1/analyses (Brücke Phase 2, Hüpfpfad, Satz-Puzzle)
│   │       ├── prosody_ballon.js               # -> POST /v1/prosody  (Ballonfahrt Tonhöhe / Prosodie)
│   │       └── mouth_fotomodul.js              # -> POST /v1/fotomodul (Fotomodul Video -> Ergebnisvideo + Ampel)
│   ├── index.html                              # Dorf-Startseite
│   ├── muehle.html                             # 1. Mühlrad (leicht · Lautstärke im Zielring)
│   ├── bruecke.html                            # 2. Brücke bauen (leicht · Laute halten, Biber im Bauhelm)
│   ├── ballon.html                             # 3. Ballonfahrt (leicht · Tonhöhe in Bahn steuern)
│   ├── huepfpfad.html                          # 4. Hüpfpfad (mittel · 10 Wörter über Steine im Sumpf)
│   ├── satzpuzzle.html                         # 5. Satz-Puzzle (schwer · 12 Puzzleteile auf Holztisch)
│   ├── fotomodul.html                          # Fotomodul (Video-Upload -> Ergebnisvideo + Ampelfeedback)
│   └── team.html                               # Team- & Konfigurationsportal
│
├── backend/                                    # Modulares Python-FastAPI-Backend (Port 7860)
│   ├── app.py                                  # Liefert web/ sowie alle /v1/*-Schnittstellen aus
│   ├── requirements.txt                        # Python-Abhängigkeiten
│   └── integrations/                           # Isolierte Ordner pro Teilprojekt (kein Überschneiden!)
│       ├── phoneme_analyses/                   # POST /v1/analyses (CommonPhone, GOP, Ähnlichkeitstabelle)
│       ├── prosody_ballon/                     # POST /v1/prosody  (Praat/Parselmouth F0 & Prosodie)
│       └── mouth_fotomodul/                    # POST /v1/fotomodul (Forced Alignment + Face Landmarks)
│
├── Dockerfile                                  # Produktions-Container (Port 7860, inkl. ffmpeg & libsndfile1)
├── docker-compose.yml                          # 1-Befehl-Serverbetrieb mit Caddy (HTTPS) & Watchtower (Auto-Update)
└── Caddyfile                                   # Automatischer Reverse-Proxy (HTTP sofort / HTTPS mit Domain)
```

---

## Eigenes Modell in 2 Minuten anbinden (2 Möglichkeiten pro Teilprojekt)

### Möglichkeit A: Eigenen Server / eigenes Repo per URL verknüpfen (ohne Python-Merge)
1. Auf GitHub [`web/config/endpoints.json`](web/config/endpoints.json) öffnen (Stift-Symbol oben rechts).
2. Die eigene HTTPS- oder Localhost-Adresse beim jeweiligen Modul eintragen:
   - **Phoneme / GOP / Ähnlichkeitstabelle:** `modules.phoneme_analyses.url` (erwartet `POST /v1/analyses`)
   - **Ballonfahrt / Prosodie:** `modules.prosody_ballon.url` + `"mode": "backend_post"` (erwartet `POST /v1/prosody`)
   - **Fotomodul (Mundbewegung + Forced Alignment):** `modules.mouth_fotomodul.url` (erwartet `POST /v1/fotomodul`)
   - Oder für einen gemeinsamen Backend-Server einmalig oben `"backendBaseUrl": "https://..."` setzen.
3. **Commit changes** klicken — nach ~30 Sekunden nutzt die Live-Seite den eingetragenen Endpunkt.

### Möglichkeit B: Python-Code direkt im eigenen Integrations-Ordner ablegen
Jedes Teilprojekt hat seinen eigenen isolierten Ordner mit eigener Kurzanleitung:
- [`backend/integrations/phoneme_analyses/README.md`](backend/integrations/phoneme_analyses/README.md) — `sprachanalyse/`-Ordner hineinlegen -> wird automatisch erkannt.
- [`backend/integrations/prosody_ballon/README.md`](backend/integrations/prosody_ballon/README.md) — `custom_prosody_hook(...)` in `router.py` befüllen (`praat-parselmouth` ist vorinstalliert).
- [`backend/integrations/mouth_fotomodul/README.md`](backend/integrations/mouth_fotomodul/README.md) — `custom_mouth_pipeline(...)` in `router.py` befüllen (`ffmpeg` extrahiert die 16-kHz-WAV automatisch aus dem hochgeladenen MP4/MOV-Video).

---

## Container starten (Cloud-VM, Hochschulserver oder lokal)

### 1. Komplett-Stack mit Auto-Update & HTTPS (z. B. Hetzner Cloud / Hochschul-VM)
Auf einem frischen Ubuntu-Server mit Docker genügt:

```bash
git clone https://github.com/ypdobr/phonia.git
cd phonia
docker compose up -d
```

- Sofort erreichbar unter `http://<SERVER-IP>/` (sowohl Dorf-GUI als auch `/v1/analyses`, `/v1/prosody`, `/v1/fotomodul` und `/api/health`).
- Optional für automatisches Let's-Encrypt-HTTPS: `PHONIA_DOMAIN=phonia.example.de docker compose up -d`.
- **Kein manueller Wartungsaufwand:** `watchtower` prüft alle 2 Minuten `ghcr.io/ypdobr/phonia:latest`. Sobald jemand im Team auf GitHub `main` pusht, aktualisiert sich der Server von selbst.

### 2. Einzel-Container ohne Compose (Lokal / Railway / Coolify / Hugging Face Spaces)
```bash
docker run --rm -p 7860:7860 ghcr.io/ypdobr/phonia:latest
```
Danach im Browser `http://localhost:7860` öffnen.

### 3. Lokal ohne Docker entwickeln
```bash
pip install -r backend/requirements.txt
python -m uvicorn backend.app:app --reload --port 7860
```

---

## Hinweise & Lizenzen
Dies ist ein Hochschul-Studienprojekt und kein Medizinprodukt. Alle eingesetzten Open-Source-Komponenten und Medienlizenzen sind in [`web/LIZENZEN.md`](web/LIZENZEN.md) dokumentiert.
