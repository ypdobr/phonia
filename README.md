# PHONIA, ein Dorf voller Sprechspiele

Ausprobieren: https://ypdobr.github.io/phonia/

Ein Prototyp für Erwachsene, die ihre Aussprache, Satzmelodie und Sprechpausen üben möchten. Jedes Haus im Dorf ist ein interaktives Spiel mit Gebärdensprach-Anleitung (DGS), Auswertung (0 bis 100) und fünfdimensionalem Messvektor.

| Station | Was man tut | Was ausgewertet wird |
|---|---|---|
| Laden | Tasse, Tasche, Kasse bestellen | Lautkontraste, Zielnähe und Stimmpegel |
| Ballonfahrt | Summen, dann einen Satz als Frage oder Aussage sprechen | Tonhöhe (F0) und Satzmelodie in Halbtönen |
| Mühle | Sätze mit ruhigen Gliederungspausen sprechen | Sprechtempo (Silben/s) und Pausenlänge |
| Fotostudio | Tür, Tier, lösen, lesen vor der Kamera sprechen | Lippenrundung und Mundbreite |
| Lesebuch | Ganze Sätze und Minimalpaare vorlesen | Wort-für-Wort-Auswertung, GOP, CARinA-50, PanPhon-Vektor und Wellenform |
| Team & REST-API | Modul-Login für externe Analyse-Endpunkte | Anbindung von `/analyse`, `/prosodie` und `/mundbild` |

Standardmäßig werden Mikrofon und Kamera ausschließlich lokal im Browser ausgewertet. Es wird nichts gespeichert und nichts verschickt (`Content-Security-Policy` blockiert Drittserver). Nur wer im Team-Portal ausdrücklich einen eigenen Analyse-Server verbindet, sendet Testaufnahmen an diese eigene Adresse.

Das ist ein Studienprojekt und kein Medizinprodukt.

## Selbst starten

Im Ordner `python -m http.server 8000` aufrufen und dann http://localhost:8000 öffnen. Ohne Mikrofon und Kamera läuft jede Station mit `?demo` an der Adresse.

Alle eingesetzten Open-Source-Bibliotheken und Medienlizenzen stehen in [LIZENZEN.md](LIZENZEN.md).
