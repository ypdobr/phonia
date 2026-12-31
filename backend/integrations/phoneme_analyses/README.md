# Modul 1: Phonemerkennung, GOP & Ähnlichkeitstabelle (`POST /v1/analyses`)

Dieser Ordner gehört ausschließlich zum Teilprojekt **Phonemerkennung / GOP / Ähnlichkeitstabelle** (genutzt von **Brücke Phase 2**, **Hüpfpfad** und **Satz-Puzzle**).

## Zwei Wege zur Anbindung (ohne andere Module anzufassen)

### Weg A: Eigenen Server / eigenes Repo per URL anbinden (30 Sekunden)
1. Im [Team-Studio](https://phonia.a7e97cfb.nip.io/team.html) anmelden und Tab 3 öffnen.
2. Bei „Phoneme, GOP & Ähnlichkeit“ die Adresse des eigenen Servers eintragen (z. B. `https://mein-analyse-server.example/v1/analyses`) und speichern. Das gilt sofort für alle.

### Weg B: Paket `sprachanalyse` direkt auf dem Server laufen lassen
1. Im [Team-Studio](https://phonia.a7e97cfb.nip.io/team.html) anmelden und Tab 2 öffnen.
2. Den Ordner `sprachanalyse/` (oder den ganzen Ordner `Uebergabe/`) als ZIP hochladen, Zielordner `phoneme_analyses`. Modelle nicht mitschicken, die lädt der Server selbst.
3. Nach ein bis zwei Minuten steht in der Übersicht „Live: Phonemmodell aktiv“.

Aufgerufen wird `sprachanalyse.analysiere(datei, text)` in einem eigenen Prozess (`worker.py`). Fehlt etwas oder meldet das Paket einen Fehler, steht der Grund in Tab 4 bei den Server-Logs, und die Übungen laufen so lange als Simulation weiter.

Weitere Python-Pakete gehören in [`backend/requirements.txt`](../../requirements.txt).
