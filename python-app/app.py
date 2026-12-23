"""Local EVE Fleet Loot & Market Dashboard server (Python 3.14 stdlib only).

Start:
  py -3.14 app.py          # startet Server & öffnet Browser
  py -3.14 app.py --no-browser
"""

from __future__ import annotations

import json
import mimetypes
import queue
import re
import shutil
import sys
import threading
import time
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

import db
import esi
import watcher

HOST = "127.0.0.1"
PORT = 3000
STATIC_DIR = Path(__file__).resolve().parent / "static"

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("font/woff2", ".woff2")

# Thread-safe SSE subscriber registry
_sse_lock = threading.Lock()
_sse_clients: list[queue.Queue[str]] = []


def broadcast(event: dict[str, Any]) -> None:
    payload = f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
    with _sse_lock:
        for q in list(_sse_clients):
            try:
                q.put_nowait(payload)
            except queue.Full:
                pass


def _parse_exclude_from_query(qs: dict[str, list[str]]) -> dict[str, bool]:
    keys = ("nullsec", "lowsec", "highsec", "npcStations", "playerStations")
    if not any(k in qs for k in keys):
        return db.get_settings()["excludeFlags"]

    def to_bool(key: str) -> bool:
        val = (qs.get(key) or [""])[0].lower()
        return val in ("true", "1")

    return {k: to_bool(k) for k in keys}


def _safe_basename(name: str) -> str:
    base = Path(name).name
    return re.sub(r"[^a-zA-Z0-9._-]", "_", base)


class DashboardHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        # Keep console clean (only log errors if needed)
        return

    def _send_json(self, data: Any, status: int = 200) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length") or "0")
        if length <= 0:
            return {}
        if length > 10 * 1024 * 1024:
            raise ValueError("Payload zu groß (max. 10 MB).")
        raw = self.rfile.read(length).decode("utf-8")
        parsed = json.loads(raw) if raw.strip() else {}
        return parsed if isinstance(parsed, dict) else {}

    def _handle_sse(self) -> None:
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()

        client_q: queue.Queue[str] = queue.Queue(maxsize=100)
        with _sse_lock:
            _sse_clients.append(client_q)
        try:
            init_events = [
                {"type": "watcher_update", "status": watcher.get_watcher_status()},
                {"type": "sync_progress", "status": esi.get_sync_status()},
            ]
            for ev in init_events:
                self.wfile.write(f"data: {json.dumps(ev, ensure_ascii=False)}\n\n".encode("utf-8"))
            self.wfile.flush()

            while True:
                try:
                    msg = client_q.get(timeout=15)
                    self.wfile.write(msg.encode("utf-8"))
                    self.wfile.flush()
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            pass
        finally:
            with _sse_lock:
                if client_q in _sse_clients:
                    _sse_clients.remove(client_q)

    def _serve_static(self, req_path: str) -> None:
        if not STATIC_DIR.is_dir():
            self._send_json({"error": "Frontend-Ordner static/ fehlt."}, status=404)
            return

        rel = unquote(req_path).lstrip("/")
        if not rel or rel.endswith("/"):
            rel = "index.html"

        resolved_root = STATIC_DIR.resolve()
        candidate = (resolved_root / rel).resolve()
        try:
            candidate.relative_to(resolved_root)
        except ValueError:
            self._send_json({"error": "Forbidden"}, status=403)
            return

        if not candidate.is_file():
            # SPA fallback for client routes
            if "." not in Path(rel).name:
                candidate = resolved_root / "index.html"
            else:
                self.send_error(HTTPStatus.NOT_FOUND)
                return

        if not candidate.is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return

        data = candidate.read_bytes()
        mime, _ = mimetypes.guess_type(str(candidate))
        content_type = mime or "application/octet-stream"
        if content_type.startswith("text/") or content_type == "application/javascript":
            content_type += "; charset=utf-8"

        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        try:
            if path == "/api/events":
                self._handle_sse()
                return

            if path == "/api/settings":
                self._send_json({"settings": db.get_settings(), "watcher": watcher.get_watcher_status()})
                return

            if path == "/api/sessions":
                self._send_json(
                    {
                        "sessions": db.list_sessions(),
                        "activeSessionId": db.get_settings()["activeSessionId"],
                    }
                )
                return

            m = re.fullmatch(r"/api/sessions/([^/]+)", path)
            if m:
                sid = unquote(m.group(1))
                flags = _parse_exclude_from_query(qs)
                detail = db.get_session_detail(sid, flags)
                if not detail:
                    self._send_json({"error": "Session nicht gefunden."}, 404)
                    return
                self._send_json(detail)
                return

            if path == "/api/market/regions":
                self._send_json({"regions": db.get_regions()})
                return

            if path == "/api/market/stats":
                self._send_json({"stats": esi.get_esi_stats(), "sync": esi.get_sync_status()})
                return

            if path == "/api/market/groups":
                self._send_json({"groups": db.list_market_groups()})
                return

            if path == "/api/market/items":
                region_id = int((qs.get("regionId") or [str(db.get_settings()["defaultRegionId"])])[0])
                q = (qs.get("q") or [""])[0]
                gid_raw = (qs.get("groupId") or [""])[0]
                group_id = int(gid_raw) if gid_raw else None
                tids_raw = (qs.get("typeIds") or [None])[0]
                type_ids: list[int] | None = None
                if tids_raw is not None:
                    type_ids = [int(x.strip()) for x in tids_raw.split(",") if x.strip().isdigit()]
                limit = int((qs.get("limit") or ["200"])[0])
                flags = _parse_exclude_from_query(qs)
                items = db.search_market_items(
                    query=q,
                    group_id=group_id,
                    type_ids=type_ids,
                    region_id=region_id,
                    exclude_flags=flags,
                    limit=limit,
                )
                self._send_json({"items": items})
                return

            m = re.fullmatch(r"/api/market/items/(\d+)/compare", path)
            if m:
                type_id = int(m.group(1))
                if type_id <= 0:
                    self._send_json({"error": "Ungültige Item-ID."}, 400)
                    return
                quotes = db.get_region_price_quotes(type_id)
                last_fetched_at: str | None = None
                for q_row in quotes:
                    ft = q_row.get("fetchedAt")
                    if ft and (last_fetched_at is None or ft > last_fetched_at):
                        last_fetched_at = ft
                self._send_json({"quotes": quotes, "lastFetchedAt": last_fetched_at})
                return

            m = re.fullmatch(r"/api/market/items/(\d+)", path)
            if m:
                type_id = int(m.group(1))
                region_id = int((qs.get("regionId") or [str(db.get_settings()["defaultRegionId"])])[0])
                flags = _parse_exclude_from_query(qs)
                item = db.get_market_item_by_id(type_id, region_id, flags)
                history = db.get_item_price_history(region_id, type_id, 500)
                snap = db.get_item_snapshots(region_id, type_id, flags)
                self._send_json(
                    {
                        "item": item
                        or {"typeId": type_id, "name": f"Type #{type_id}", "marketGroupId": None},
                        "regionId": region_id,
                        "history": history,
                        "snapshots": snap["snapshots"],
                        "topSellOrders": snap["topSellOrders"],
                        "topBuyOrders": snap["topBuyOrders"],
                        "filteredSummary": snap["latestSummary"],
                    }
                )
                return

            if path == "/api/imported-dir":
                self._send_json({"importedDir": str(db.IMPORTED_LOGS_DIR)})
                return

            if path.startswith("/api/"):
                self._send_json({"error": "Endpoint nicht gefunden."}, 404)
                return

            self._serve_static(path)
        except Exception as exc:
            self._send_json({"error": str(exc)}, 500)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        try:
            body = self._read_json()

            if path == "/api/watcher/scan":
                sid = body.get("sessionId") if isinstance(body.get("sessionId"), str) else None
                result = watcher.scan_watch_folder(sid)
                self._send_json({"result": result, "watcher": watcher.get_watcher_status()})
                return

            if path == "/api/watcher/drop-sample":
                src = db.SAMPLE_LOGS_DIR / "example-fleet-loot.txt"
                if not src.is_file():
                    self._send_json({"error": "Beispieldatei nicht gefunden."}, 404)
                    return
                watch_dir = Path(db.get_settings()["watchPath"])
                watch_dir.mkdir(parents=True, exist_ok=True)
                target_name = f"Fleet_Loot_Sample_{int(time.time() * 1000)}.txt"
                shutil.copy2(src, watch_dir / target_name)
                sid = body.get("sessionId") if isinstance(body.get("sessionId"), str) else None
                result = watcher.scan_watch_folder(sid)
                self._send_json(
                    {"dropped": target_name, "result": result, "watcher": watcher.get_watcher_status()}
                )
                return

            if path == "/api/sessions":
                name = str(body.get("name") or "").strip()
                if not name:
                    self._send_json({"error": "Session-Name ist erforderlich."}, 400)
                    return
                session = db.create_session(
                    name=name,
                    payout_rate=float(body["payoutRate"])
                    if isinstance(body.get("payoutRate"), (int, float))
                    else None,
                    price_region_id=int(body["priceRegionId"])
                    if isinstance(body.get("priceRegionId"), (int, float))
                    else None,
                    notes=str(body.get("notes") or ""),
                )
                broadcast({"type": "sessions_changed"})
                self._send_json({"session": session}, 201)
                return

            m = re.fullmatch(r"/api/sessions/([^/]+)/resolve-esi", path)
            if m:
                sid = unquote(m.group(1))
                if not db.get_session_detail(sid):
                    self._send_json({"error": "Session nicht gefunden."}, 404)
                    return
                resolved = esi.resolve_session_entities(sid)
                updated = db.get_session_detail(sid)
                broadcast({"type": "sessions_changed"})
                self._send_json({"resolved": resolved, "detail": updated})
                return

            m = re.fullmatch(r"/api/sessions/([^/]+)/import-text", path)
            if m:
                sid = unquote(m.group(1))
                if not db.get_session_detail(sid):
                    self._send_json({"error": "Session nicht gefunden."}, 404)
                    return
                content = str(body.get("content") or "")
                if not content.strip():
                    self._send_json({"error": "Dateiinhalt ist leer."}, 400)
                    return
                raw_name = _safe_basename(str(body.get("fileName") or f"upload_{int(time.time())}.txt"))
                safe_name = raw_name if re.search(r"\.(txt|tsv)$", raw_name, re.IGNORECASE) else f"{raw_name}.txt"
                watch_dir = Path(db.get_settings()["watchPath"])
                watch_dir.mkdir(parents=True, exist_ok=True)
                (watch_dir / safe_name).write_text(content, encoding="utf-8")
                result = watcher.scan_watch_folder(sid)
                self._send_json({"result": result, "detail": db.get_session_detail(sid)})
                return

            if path == "/api/market/regions/sync":
                count = esi.sync_all_regions()
                self._send_json({"count": count, "regions": db.get_regions()})
                return

            if path == "/api/market/groups/sync":
                force = body.get("force") is True
                try:
                    esi.sync_market_groups_tree_async(force=force)
                except RuntimeError as exc:
                    self._send_json({"error": str(exc)}, 409)
                    return
                self._send_json({"status": esi.get_sync_status()}, 202)
                return

            m = re.fullmatch(r"/api/market/groups/(\d+)/load", path)
            if m:
                gid = int(m.group(1))
                loaded = esi.load_market_group_details(gid)
                self._send_json({"loaded": loaded, "groups": db.list_market_groups()})
                return

            if path == "/api/market/stations/resolve":
                raw_locs = body.get("locations") if isinstance(body.get("locations"), list) else []
                locs: list[dict[str, Any]] = []
                for entry in raw_locs[:100]:
                    if not isinstance(entry, dict):
                        continue
                    try:
                        lid = int(entry.get("locationId") or 0)
                    except (TypeError, ValueError):
                        continue
                    if lid <= 0:
                        continue
                    sid = entry.get("systemId")
                    locs.append({"locationId": lid, "systemId": sid})
                if not locs:
                    self._send_json({"npcResolved": 0, "systemsResolved": 0, "playerStructures": 0})
                    return
                result = esi.resolve_order_stations(locs)
                self._send_json(result)
                return

            if path == "/api/market/items/lookup-esi":
                q = str(body.get("query") or "").strip()
                if not q:
                    self._send_json({"error": "Suchbegriff fehlt."}, 400)
                    return
                found = esi.search_items_via_esi_fallback(q)
                self._send_json({"found": found})
                return

            m = re.fullmatch(r"/api/market/items/(\d+)/compare", path)
            if m:
                type_id = int(m.group(1))
                if type_id <= 0:
                    self._send_json({"error": "Ungültige Item-ID."}, 400)
                    return
                scope = "all" if body.get("scope") == "all" else "hubs"
                self.close_connection = True
                self.send_response(200)
                self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
                self.send_header("Cache-Control", "no-cache, no-transform")
                self.send_header("X-Accel-Buffering", "no")
                self.send_header("Connection", "close")
                self.end_headers()

                cancel_ev = threading.Event()
                write_lock = threading.Lock()

                def write_line(payload: dict[str, Any]) -> None:
                    if cancel_ev.is_set():
                        return
                    raw_line = (json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8")
                    with write_lock:
                        if cancel_ev.is_set():
                            return
                        try:
                            self.wfile.write(raw_line)
                            self.wfile.flush()
                        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                            cancel_ev.set()

                try:
                    target_regions = db.get_regions()
                    if scope == "all" and len(target_regions) < 15:
                        write_line({"type": "status", "message": "Lade alle K-Space-Regionen aus ESI…"})
                        esi.sync_all_regions()
                        target_regions = db.get_regions()
                        write_line({"type": "regions", "regions": target_regions})
                    if scope == "hubs":
                        target_regions = [r for r in target_regions if r.get("isHub")]

                    existing_quotes = db.get_region_price_quotes(type_id)
                    cached_map = {int(q["regionId"]): q for q in existing_quotes}

                    write_line({"type": "start", "total": len(target_regions)})

                    def on_quote(
                        quote: dict[str, Any], comp: int, total: int, rule_exceeded: bool
                    ) -> None:
                        saved = (
                            quote
                            if quote.get("error")
                            else {**quote, "fetchedAt": db.upsert_region_price_quote(type_id, quote)}
                        )
                        write_line(
                            {
                                "type": "quote",
                                "quote": saved,
                                "completed": comp,
                                "total": total,
                                "ruleExceeded": rule_exceeded,
                            }
                        )

                    stats = esi.compare_item_across_regions(
                        type_id=type_id,
                        regions=target_regions,
                        cached_quotes=cached_map,
                        on_quote=on_quote,
                        cancel=cancel_ev,
                    )
                    write_line(
                        {
                            "type": "done",
                            "fetched": stats["fetched"],
                            "ruleExceeded": stats["ruleExceeded"],
                        }
                    )
                except Exception as exc:
                    write_line({"type": "error", "error": str(exc)})
                return

            if path == "/api/market/sync/estimate":
                region_id = int(body.get("regionId") or db.get_settings()["defaultRegionId"])
                type_ids = [int(x) for x in (body.get("typeIds") or [])]
                include_history = body.get("includeHistory") is not False
                include_orders = body.get("includeOrders") is not False
                force_history = body.get("forceHistory") is True
                est = esi.estimate_price_sync(
                    region_id,
                    type_ids,
                    include_orders,
                    force_history,
                    include_history=include_history,
                )
                self._send_json({"estimate": est})
                return

            if path == "/api/market/sync/start":
                region_id = int(body.get("regionId") or db.get_settings()["defaultRegionId"])
                type_ids = [int(x) for x in (body.get("typeIds") or [])]
                include_history = body.get("includeHistory") is not False
                include_orders = body.get("includeOrders") is not False
                force_history = body.get("forceHistory") is True
                if not type_ids:
                    self._send_json({"error": "Keine Items zum Abrufen ausgewählt."}, 400)
                    return
                if not include_history and not include_orders:
                    self._send_json(
                        {"error": "Mindestens Live-Orders oder Market History muss aktiv sein."},
                        400,
                    )
                    return
                try:
                    esi.run_price_sync_async(
                        region_id,
                        type_ids,
                        include_orders,
                        force_history,
                        include_history=include_history,
                    )
                except RuntimeError as exc:
                    self._send_json({"error": str(exc)}, 409)
                    return
                self._send_json({"status": esi.get_sync_status()}, 202)
                return

            if path == "/api/market/sync/abort":
                esi.abort_active_sync()
                self._send_json({"ok": True, "status": esi.get_sync_status()})
                return

            self._send_json({"error": "Endpoint nicht gefunden."}, 404)
        except Exception as exc:
            self._send_json({"error": str(exc)}, 500)

    def do_PUT(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path != "/api/settings":
            self._send_json({"error": "Endpoint nicht gefunden."}, 404)
            return
        try:
            body = self._read_json()
            patch: dict[str, Any] = {}
            if isinstance(body.get("watchPath"), str):
                patch["watchPath"] = body["watchPath"].strip()
            if "activeSessionId" in body and (
                body["activeSessionId"] is None or isinstance(body["activeSessionId"], str)
            ):
                patch["activeSessionId"] = body["activeSessionId"]
            if isinstance(body.get("defaultRegionId"), (int, float)):
                patch["defaultRegionId"] = int(body["defaultRegionId"])
            if isinstance(body.get("defaultPayoutRate"), (int, float)):
                patch["defaultPayoutRate"] = float(body["defaultPayoutRate"])
            if isinstance(body.get("watcherEnabled"), bool):
                patch["watcherEnabled"] = body["watcherEnabled"]
            if isinstance(body.get("excludeFlags"), dict):
                patch["excludeFlags"] = {**db.DEFAULT_EXCLUDE_FLAGS, **body["excludeFlags"]}

            updated = db.update_settings(patch)
            if "watchPath" in patch or "watcherEnabled" in patch:
                watcher.restart_watcher()
            self._send_json({"settings": updated, "watcher": watcher.get_watcher_status()})
        except Exception as exc:
            self._send_json({"error": str(exc)}, 500)

    def do_PATCH(self) -> None:
        parsed = urlparse(self.path)
        m = re.fullmatch(r"/api/sessions/([^/]+)", parsed.path)
        if not m:
            self._send_json({"error": "Endpoint nicht gefunden."}, 404)
            return
        try:
            sid = unquote(m.group(1))
            updated = db.update_session(sid, self._read_json())
            if not updated:
                self._send_json({"error": "Session nicht gefunden."}, 404)
                return
            broadcast({"type": "sessions_changed"})
            self._send_json({"session": updated})
        except Exception as exc:
            self._send_json({"error": str(exc)}, 500)

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        m = re.fullmatch(r"/api/sessions/([^/]+)", parsed.path)
        if not m:
            self._send_json({"error": "Endpoint nicht gefunden."}, 404)
            return
        try:
            sid = unquote(m.group(1))
            qs = parse_qs(parsed.query)
            delete_files = (qs.get("deleteFiles") or [""])[0].lower() in ("true", "1")
            outcome = db.delete_session(sid, delete_files)
            if not outcome["deleted"]:
                self._send_json({"error": "Session nicht gefunden."}, 404)
                return
            broadcast({"type": "sessions_changed"})
            broadcast(
                {
                    "type": "toast",
                    "level": "info",
                    "message": (
                        f"Session gelöscht ({outcome['filesRemoved']} Log-Datei(en) entfernt)."
                        if delete_files
                        else "Session gelöscht (archivierte Logs bleiben in imported-logs/)."
                    ),
                }
            )
            self._send_json(outcome)
        except Exception as exc:
            self._send_json({"error": str(exc)}, 500)


class QuietThreadingHTTPServer(ThreadingHTTPServer):
    def handle_error(self, request: Any, client_address: Any) -> None:
        exc = sys.exc_info()[1]
        if isinstance(exc, (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
            return
        if isinstance(exc, OSError) and getattr(exc, "winerror", None) in (10053, 10054):
            return
        super().handle_error(request, client_address)


def main() -> None:
    db.ensure_directories()
    db.get_db()
    watcher.set_watcher_emitter(broadcast)
    esi.set_esi_emitter(broadcast)
    watcher.restart_watcher()

    url = f"http://{HOST}:{PORT}"
    try:
        server = QuietThreadingHTTPServer((HOST, PORT), DashboardHandler)
    except OSError as exc:
        print(f"Fehler beim Start auf {url}: {exc}")
        print("Prüfe, ob Port 3000 bereits von einem anderen Programm belegt ist.")
        sys.exit(1)

    print(f"EVE Fleet Loot & Market Dashboard läuft auf {url}")
    print(f"Datenbank:       {db.DB_PATH}")
    print(f"Archiv-Ordner:   {db.IMPORTED_LOGS_DIR}")
    print("Zum Beenden Strg+C drücken.")

    if "--no-browser" not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer beendet.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
