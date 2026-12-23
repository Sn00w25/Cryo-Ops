# EVE Fleet Loot & Market Dashboard (Python 3.14 · Windows 11)

Läuft **ohne zusätzliche Installationen** (kein `pip install`, kein Node.js, kein Datenbankserver) ausschließlich mit der Python-3.14-Standardbibliothek.

## Starten

- **Schnellstart (Windows 11):** `start.bat` doppelklicken — der Server startet und öffnet automatisch `http://127.0.0.1:3000`.
- **In VS Code:** Ordner `python-app` öffnen und `app.py` starten (oder `F5` drücken).

## Lokale Ordner & Datenbank

Beim ersten Start legt das Tool automatisch neben `app.py` an:

- `data\eve-dashboard.sqlite` — lokale SQLite-Datenbank (Sessions, Logs, 30T-Preishistorie, Live-Orders, Stationen, Systeme)
- `imported-logs\<sessionId>\` — hierher werden importierte `.txt`/`.tsv`-Logs ausgeschnitten und archiviert
- `watch-inbox\` — Standard-Überwachungsordner (falls `%USERPROFILE%\Documents\EVE\logs\Fleetlogs` existiert, wird dieser automatisch genutzt; jederzeit links in der Sidebar änderbar)

## Hinweise

- Alle ESI-Anfragen laufen lokal von deinem PC direkt gegen `https://esi.evetech.net/latest`.
- Zum Beenden im Terminal `Strg+C` drücken.
