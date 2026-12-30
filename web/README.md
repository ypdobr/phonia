# PHONIA · Fünf Sprechübungen im Dorf

Live ausprobieren: https://phonia.167-233-124-251.sslip.io/
Ohne Mikrofon (mit Beispielstimme): https://phonia.167-233-124-251.sslip.io/?demo

PHONIA macht sichtbar, was die eigene Stimme gerade tut. Im Dorf stehen fünf Sprechübungen in drei Schwierigkeitsstufen bereit:

| Nr. | Übung | Stufe | Geübt wird | Auswertung |
|---|---|---|---|---|
| 1 | Mühlrad (`muehle.html`) | leicht | Lautstärke im Zielring halten | live im Browser |
| 2 | Brücke bauen (`bruecke.html`) | leicht | Vokale und haltbare Laute halten | live im Browser, Phase 2 mit Lautnähe |
| 3 | Ballonfahrt (`ballon.html`) | leicht | Tonhöhe in einer vorgegebenen Bahn steuern | live im Browser |
| 4 | Hüpfpfad (`huepfpfad.html`) | mittel | 10 Wörter verständlich über Steine sprechen | nach jedem Wort (`POST /v1/analyses` oder Mock) |
| 5 | Satz-Puzzle (`satzpuzzle.html`) | schwer | Ganze Sätze zu einem 12-Teile-Bild zusammensetzen | nach jedem Satz (`POST /v1/analyses` oder Mock) |

Über den Schalter **Hintergrund aus** oben rechts lässt sich eine ruhige, kontraststarke Darstellung einschalten. Unter **Team** lassen sich alle Schwellenwerte, der Lautstärkebereich (`minDbfs` / `maxDbfs`), sämtliche Mock-Fälle und die Backend-Adresse ohne Codeänderung einstellen.

Dies ist ein Hochschul-Studienprojekt und kein Medizinprodukt.

## Lokal starten

Im Ordner `python -m http.server 8000` aufrufen und http://localhost:8000 öffnen.
Alle eingesetzten Open-Source-Bibliotheken und Medienlizenzen stehen in [LIZENZEN.md](LIZENZEN.md).
