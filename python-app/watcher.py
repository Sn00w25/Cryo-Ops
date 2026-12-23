"""Polling folder watcher with safe cut-and-move archival (stdlib only)."""

from __future__ import annotations

import os
import re
import shutil
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

import db
from parser import parse_eve_loot_log

_emit: Callable[[dict[str, Any]], None] = lambda _ev: None
_scan_lock = threading.Lock()
_stop_event = threading.Event()
_thread: threading.Thread | None = None

_status: dict[str, Any] = {
    "enabled": True,
    "watchPath": "",
    "importedDir": str(db.IMPORTED_LOGS_DIR),
    "exists": False,
    "lastScanAt": None,
    "lastMovedFile": None,
    "lastError": None,
    "pendingCount": 0,
}


def set_watcher_emitter(fn: Callable[[dict[str, Any]], None]) -> None:
    global _emit
    _emit = fn


def get_watcher_status() -> dict[str, Any]:
    settings = db.get_settings()
    watch_path = settings["watchPath"]
    p = Path(watch_path) if watch_path else None
    exists = bool(p and p.is_dir())
    pending = 0
    if exists and p is not None:
        try:
            pending = sum(
                1
                for f in p.iterdir()
                if f.is_file() and re.search(r"\.(txt|tsv)$", f.name, re.IGNORECASE)
            )
        except OSError:
            pending = 0
    return {
        **_status,
        "enabled": settings["watcherEnabled"],
        "watchPath": watch_path,
        "importedDir": str(db.IMPORTED_LOGS_DIR),
        "exists": exists,
        "pendingCount": pending,
    }


def _unique_destination(target_dir: Path, file_name: str) -> Path:
    candidate = target_dir / file_name
    if not candidate.exists():
        return candidate
    stem = Path(file_name).stem
    ext = Path(file_name).suffix
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H-%M-%S-%fZ")
    candidate = target_dir / f"{stem}_{stamp}{ext}"
    idx = 1
    while candidate.exists():
        candidate = target_dir / f"{stem}_{stamp}_{idx}{ext}"
        idx += 1
    return candidate


def _move_file_safe(src: Path, dest: Path) -> None:
    try:
        os.replace(src, dest)
    except OSError:
        # Cross-drive fallback on Windows (C:\ -> D:\)
        shutil.copy2(src, dest)
        if src.stat().st_size == dest.stat().st_size:
            src.unlink()
        else:
            raise RuntimeError("Dateigröße stimmt nach dem Kopieren nicht überein.")


def scan_watch_folder(target_session_id: str | None = None) -> dict[str, Any]:
    if not _scan_lock.acquire(blocking=False):
        return {"moved": 0, "entriesAdded": 0, "errors": []}

    result: dict[str, Any] = {"moved": 0, "entriesAdded": 0, "errors": []}
    try:
        settings = db.get_settings()
        watch_path = settings["watchPath"]
        _status["watchPath"] = watch_path
        _status["lastScanAt"] = db.now_iso()

        if not watch_path or not Path(watch_path).exists():
            _status["exists"] = False
            _status["lastError"] = f"Ordner nicht gefunden: {watch_path}"
            _emit({"type": "watcher_update", "status": get_watcher_status()})
            return result

        p = Path(watch_path)
        if not p.is_dir():
            _status["exists"] = False
            _status["lastError"] = f"Pfad ist kein Ordner: {watch_path}"
            _emit({"type": "watcher_update", "status": get_watcher_status()})
            return result

        _status["exists"] = True
        _status["lastError"] = None

        files = sorted(
            f
            for f in p.iterdir()
            if f.is_file() and re.search(r"\.(txt|tsv)$", f.name, re.IGNORECASE)
        )
        if not files:
            _emit({"type": "watcher_update", "status": get_watcher_status()})
            return result

        all_sessions = db.list_sessions()
        session_id = target_session_id or settings["activeSessionId"]
        if not session_id or not any(s["id"] == session_id for s in all_sessions):
            if all_sessions:
                session_id = all_sessions[0]["id"]
            else:
                created = db.create_session(
                    f"Fleet {datetime.now().strftime('%d.%m.%Y')}"
                )
                session_id = created["id"]

        dest_dir = db.IMPORTED_LOGS_DIR / session_id
        dest_dir.mkdir(parents=True, exist_ok=True)

        for src in files:
            try:
                if src.stat().st_size == 0:
                    continue
                raw = src.read_text(encoding="utf-8", errors="replace")
                entries = parse_eve_loot_log(raw)
                if not entries:
                    result["errors"].append(
                        f"{src.name}: Keine gültigen Loot-Zeilen erkannt (Datei bleibt im Ordner)."
                    )
                    continue

                dest = _unique_destination(dest_dir, src.name)
                added, duplicates = db.insert_loot_entries(
                    session_id, src.name, str(dest), entries
                )
                _move_file_safe(src, dest)
                result["moved"] += 1
                result["entriesAdded"] += added
                _status["lastMovedFile"] = src.name

                _emit(
                    {
                        "type": "log_imported",
                        "sessionId": session_id,
                        "fileName": src.name,
                        "storedPath": str(dest),
                        "added": added,
                        "duplicates": duplicates,
                    }
                )
                _emit(
                    {
                        "type": "toast",
                        "level": "success",
                        "message": f"{src.name} verschoben ({added} neu, {duplicates} doppelt).",
                    }
                )
            except Exception as exc:
                msg = str(exc)
                result["errors"].append(f"{src.name}: {msg}")
                _status["lastError"] = msg

        if result["moved"] > 0:
            _emit({"type": "sessions_changed"})
        _emit({"type": "watcher_update", "status": get_watcher_status()})
        return result
    finally:
        _scan_lock.release()


def _poll_loop() -> None:
    while not _stop_event.is_set():
        if db.get_settings()["watcherEnabled"]:
            scan_watch_folder()
        _stop_event.wait(2.5)


def restart_watcher() -> None:
    global _thread
    _stop_event.set()
    if _thread and _thread.is_alive():
        _thread.join(timeout=1.0)
    _stop_event.clear()

    settings = db.get_settings()
    _status["watchPath"] = settings["watchPath"]
    _status["enabled"] = settings["watcherEnabled"]

    if not settings["watcherEnabled"]:
        _emit({"type": "watcher_update", "status": get_watcher_status()})
        return

    _thread = threading.Thread(target=_poll_loop, daemon=True, name="eve-log-watcher")
    _thread.start()
    _emit({"type": "watcher_update", "status": get_watcher_status()})
