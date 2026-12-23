"""SQLite persistence layer for the EVE Fleet Loot & Market Dashboard (stdlib only)."""

from __future__ import annotations

import hashlib
import json
import os
import re
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent
DATA_DIR = ROOT_DIR / "data"
DB_PATH = DATA_DIR / "eve-dashboard.sqlite"
IMPORTED_LOGS_DIR = ROOT_DIR / "imported-logs"
DEFAULT_WATCH_DIR = ROOT_DIR / "watch-inbox"
SAMPLE_LOGS_DIR = ROOT_DIR / "sample-logs"

KNOWN_REGIONS: list[dict[str, Any]] = [
    {"regionId": 10000002, "name": "The Forge", "hubName": "Jita", "isHub": True},
    {"regionId": 10000043, "name": "Domain", "hubName": "Amarr", "isHub": True},
    {"regionId": 10000032, "name": "Sinq Laison", "hubName": "Dodixie", "isHub": True},
    {"regionId": 10000030, "name": "Heimatar", "hubName": "Rens", "isHub": True},
    {"regionId": 10000042, "name": "Metropolis", "hubName": "Hek", "isHub": True},
    {"regionId": 10000001, "name": "Derelik"},
    {"regionId": 10000016, "name": "Lonetrek"},
    {"regionId": 10000033, "name": "The Citadel"},
    {"regionId": 10000060, "name": "Delve"},
    {"regionId": 10000064, "name": "Essence"},
    {"regionId": 10000068, "name": "Verge Vendor"},
    {"regionId": 10000065, "name": "Kor-Azor"},
    {"regionId": 10000052, "name": "Kador"},
    {"regionId": 10000020, "name": "Tash-Murkon"},
    {"regionId": 10000037, "name": "Everyshore"},
    {"regionId": 10000048, "name": "Placid"},
    {"regionId": 10000044, "name": "Solitude"},
    {"regionId": 10000069, "name": "Black Rise"},
    {"regionId": 10000014, "name": "Catch"},
    {"regionId": 10000003, "name": "Vale of the Silent"},
    {"regionId": 10000023, "name": "Pure Blind"},
    {"regionId": 10000058, "name": "Fountain"},
    {"regionId": 10000007, "name": "Cache"},
    {"regionId": 10000015, "name": "Venal"},
    {"regionId": 10000031, "name": "Impass"},
    {"regionId": 10000054, "name": "Aridia"},
    {"regionId": 10000049, "name": "Khanid"},
    {"regionId": 10000038, "name": "The Bleak Lands"},
    {"regionId": 10000036, "name": "Devoid"},
    {"regionId": 10000028, "name": "Molden Heath"},
]

DEFAULT_EXCLUDE_FLAGS: dict[str, bool] = {
    "nullsec": False,
    "lowsec": False,
    "highsec": False,
    "npcStations": False,
    "playerStations": False,
}

_lock = threading.RLock()
_conn: sqlite3.Connection | None = None


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _detect_default_watch_path() -> str:
    user_profile = os.environ.get("USERPROFILE")
    if user_profile:
        eve_logs = Path(user_profile) / "Documents" / "EVE" / "logs" / "Fleetlogs"
        if eve_logs.is_dir():
            return str(eve_logs)
    return str(DEFAULT_WATCH_DIR)


def ensure_directories() -> None:
    for d in (DATA_DIR, IMPORTED_LOGS_DIR, DEFAULT_WATCH_DIR, SAMPLE_LOGS_DIR):
        d.mkdir(parents=True, exist_ok=True)


def _open_db_with_recovery() -> sqlite3.Connection:
    def _try_open() -> sqlite3.Connection:
        conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA synchronous = NORMAL;")
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("SELECT 1 FROM sqlite_master LIMIT 1").fetchall()
        return conn

    try:
        return _try_open()
    except sqlite3.DatabaseError as exc:
        msg = str(exc).lower()
        if not any(tok in msg for tok in ("malformed", "not a database", "corrupt")):
            raise
        stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H-%M-%S")
        for suffix in ("", "-wal", "-shm"):
            src = Path(f"{DB_PATH}{suffix}")
            if src.exists():
                dst = DATA_DIR / f"eve-dashboard.corrupt-{stamp}.sqlite{suffix}"
                try:
                    src.rename(dst)
                except OSError:
                    try:
                        src.unlink()
                    except OSError:
                        pass
        return _try_open()


def get_db() -> sqlite3.Connection:
    global _conn
    with _lock:
        if _conn is not None:
            return _conn
        ensure_directories()
        conn = _open_db_with_recovery()

        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS settings (
              key TEXT PRIMARY KEY,
              value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS fleet_sessions (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL,
              created_at TEXT NOT NULL,
              started_at TEXT NOT NULL,
              payout_rate REAL NOT NULL DEFAULT 90,
              price_region_id INTEGER NOT NULL DEFAULT 10000002,
              status TEXT NOT NULL DEFAULT 'active',
              notes TEXT NOT NULL DEFAULT '',
              compressed_items TEXT NOT NULL DEFAULT '[]',
              frozen_at TEXT,
              frozen_prices TEXT,
              frozen_compressed_prices TEXT
            );

            CREATE TABLE IF NOT EXISTS source_files (
              id TEXT PRIMARY KEY,
              session_id TEXT NOT NULL,
              original_name TEXT NOT NULL,
              stored_path TEXT NOT NULL,
              imported_at TEXT NOT NULL,
              entry_count INTEGER NOT NULL DEFAULT 0,
              FOREIGN KEY (session_id) REFERENCES fleet_sessions(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS loot_entries (
              id TEXT PRIMARY KEY,
              session_id TEXT NOT NULL,
              timestamp TEXT NOT NULL,
              character_name TEXT NOT NULL,
              character_id INTEGER,
              item_name TEXT NOT NULL,
              type_id INTEGER,
              item_group TEXT NOT NULL DEFAULT '',
              quantity REAL NOT NULL,
              source_file TEXT NOT NULL,
              FOREIGN KEY (session_id) REFERENCES fleet_sessions(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_loot_session ON loot_entries(session_id);

            CREATE TABLE IF NOT EXISTS characters (
              character_name TEXT PRIMARY KEY,
              character_id INTEGER NOT NULL,
              updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS market_groups (
              market_group_id INTEGER PRIMARY KEY,
              parent_group_id INTEGER,
              name TEXT NOT NULL,
              description TEXT NOT NULL DEFAULT '',
              has_types INTEGER NOT NULL DEFAULT 0,
              loaded INTEGER NOT NULL DEFAULT 0,
              updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_mg_parent ON market_groups(parent_group_id);

            CREATE TABLE IF NOT EXISTS item_types (
              type_id INTEGER PRIMARY KEY,
              name TEXT NOT NULL,
              market_group_id INTEGER,
              updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_types_name ON item_types(name COLLATE NOCASE);
            CREATE INDEX IF NOT EXISTS idx_types_group ON item_types(market_group_id);

            CREATE TABLE IF NOT EXISTS regions (
              region_id INTEGER PRIMARY KEY,
              name TEXT NOT NULL,
              hub_name TEXT,
              is_hub INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS solar_systems (
              system_id INTEGER PRIMARY KEY,
              security_status REAL NOT NULL,
              updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS stations (
              location_id INTEGER PRIMARY KEY,
              name TEXT NOT NULL,
              updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS price_history (
              region_id INTEGER NOT NULL,
              type_id INTEGER NOT NULL,
              date TEXT NOT NULL,
              average REAL NOT NULL,
              highest REAL NOT NULL,
              lowest REAL NOT NULL,
              volume REAL NOT NULL,
              order_count INTEGER NOT NULL,
              PRIMARY KEY (region_id, type_id, date)
            );
            CREATE INDEX IF NOT EXISTS idx_ph_lookup ON price_history(region_id, type_id, date DESC);

            CREATE TABLE IF NOT EXISTS order_snapshots (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              region_id INTEGER NOT NULL,
              type_id INTEGER NOT NULL,
              fetched_at TEXT NOT NULL,
              is_buy INTEGER NOT NULL,
              price REAL NOT NULL,
              volume_remain INTEGER NOT NULL,
              location_id INTEGER NOT NULL,
              system_id INTEGER NOT NULL,
              security_status REAL,
              is_player_structure INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_os_lookup ON order_snapshots(region_id, type_id, fetched_at DESC);

            CREATE TABLE IF NOT EXISTS region_price_quotes (
              type_id INTEGER NOT NULL,
              region_id INTEGER NOT NULL,
              sell_min REAL,
              sell_volume REAL NOT NULL DEFAULT 0,
              sell_count INTEGER NOT NULL DEFAULT 0,
              buy_max REAL,
              buy_volume REAL NOT NULL DEFAULT 0,
              buy_count INTEGER NOT NULL DEFAULT 0,
              fetched_at TEXT NOT NULL,
              PRIMARY KEY (type_id, region_id)
            );
            CREATE INDEX IF NOT EXISTS idx_rpq_type ON region_price_quotes(type_id);

            CREATE TABLE IF NOT EXISTS sync_cache_meta (
              region_id INTEGER NOT NULL,
              type_id INTEGER NOT NULL,
              kind TEXT NOT NULL,
              fetched_at TEXT NOT NULL,
              PRIMARY KEY (region_id, type_id, kind)
            );
            """
        )

        # Safe migrations if older SQLite DB is dropped in
        for sql in (
            "ALTER TABLE fleet_sessions ADD COLUMN compressed_items TEXT NOT NULL DEFAULT '[]';",
            "ALTER TABLE fleet_sessions ADD COLUMN frozen_at TEXT;",
            "ALTER TABLE fleet_sessions ADD COLUMN frozen_prices TEXT;",
            "ALTER TABLE fleet_sessions ADD COLUMN frozen_compressed_prices TEXT;",
        ):
            try:
                conn.execute(sql)
            except sqlite3.OperationalError:
                pass

        conn.executemany(
            """
            INSERT OR IGNORE INTO regions (region_id, name, hub_name, is_hub)
            VALUES (?, ?, ?, ?)
            """,
            [
                (r["regionId"], r["name"], r.get("hubName"), 1 if r.get("isHub") else 0)
                for r in KNOWN_REGIONS
            ],
        )

        existing = conn.execute(
            "SELECT value FROM settings WHERE key = 'watchPath'"
        ).fetchone()
        if not existing:
            defaults = {
                "watchPath": _detect_default_watch_path(),
                "activeSessionId": None,
                "defaultRegionId": 10000002,
                "defaultPayoutRate": 90,
                "excludeFlags": DEFAULT_EXCLUDE_FLAGS,
                "watcherEnabled": True,
            }
            _save_settings_locked(conn, defaults)

        conn.commit()
        _conn = conn
        _seed_demo_if_empty_locked(conn)
        return conn


def _save_settings_locked(conn: sqlite3.Connection, patch: dict[str, Any]) -> None:
    for k, v in patch.items():
        conn.execute(
            """
            INSERT INTO settings (key, value) VALUES (?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """,
            (k, json.dumps(v)),
        )


def get_settings() -> dict[str, Any]:
    with _lock:
        conn = get_db()
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
        data = {r["key"]: r["value"] for r in rows}

        def parse(key: str, fallback: Any) -> Any:
            raw = data.get(key)
            if raw is None:
                return fallback
            try:
                return json.loads(raw)
            except json.JSONDecodeError:
                return fallback

        flags = dict(DEFAULT_EXCLUDE_FLAGS)
        stored_flags = parse("excludeFlags", {})
        if isinstance(stored_flags, dict):
            flags.update(stored_flags)

        return {
            "watchPath": parse("watchPath", str(DEFAULT_WATCH_DIR)),
            "activeSessionId": parse("activeSessionId", None),
            "defaultRegionId": parse("defaultRegionId", 10000002),
            "defaultPayoutRate": parse("defaultPayoutRate", 90),
            "excludeFlags": flags,
            "watcherEnabled": bool(parse("watcherEnabled", True)),
        }


def update_settings(patch: dict[str, Any]) -> dict[str, Any]:
    with _lock:
        conn = get_db()
        _save_settings_locked(conn, patch)
        conn.commit()
        return get_settings()


def get_regions() -> list[dict[str, Any]]:
    with _lock:
        conn = get_db()
        rows = conn.execute(
            """
            SELECT region_id, name, hub_name, is_hub
            FROM regions
            WHERE region_id >= 10000000 AND region_id < 11000000
            ORDER BY is_hub DESC, name ASC
            """
        ).fetchall()
        return [
            {
                "regionId": r["region_id"],
                "name": r["name"],
                **({"hubName": r["hub_name"]} if r["hub_name"] else {}),
                "isHub": r["is_hub"] == 1,
            }
            for r in rows
        ]


def get_region_price_quotes(type_id: int) -> list[dict[str, Any]]:
    with _lock:
        conn = get_db()
        rows = conn.execute(
            """
            SELECT
              q.region_id,
              r.name AS region_name,
              r.hub_name,
              r.is_hub,
              q.sell_min,
              q.sell_volume,
              q.sell_count,
              q.buy_max,
              q.buy_volume,
              q.buy_count,
              q.fetched_at
            FROM region_price_quotes q
            JOIN regions r ON r.region_id = q.region_id
            WHERE q.type_id = ?
              AND q.region_id >= 10000000
              AND q.region_id < 11000000
            ORDER BY r.is_hub DESC, r.name ASC
            """,
            (type_id,),
        ).fetchall()
        return [
            {
                "regionId": int(r["region_id"]),
                "regionName": str(r["region_name"]),
                **({"hubName": str(r["hub_name"])} if r["hub_name"] else {}),
                "isHub": r["is_hub"] == 1,
                "sellMin": float(r["sell_min"]) if r["sell_min"] is not None else None,
                "sellVolume": float(r["sell_volume"] or 0),
                "sellCount": int(r["sell_count"] or 0),
                "buyMax": float(r["buy_max"]) if r["buy_max"] is not None else None,
                "buyVolume": float(r["buy_volume"] or 0),
                "buyCount": int(r["buy_count"] or 0),
                "fetchedAt": str(r["fetched_at"]),
            }
            for r in rows
        ]


def _set_sync_cache_timestamp_locked(
    conn: sqlite3.Connection,
    region_id: int,
    type_id: int,
    kind: str,
    fetched_at: str | None = None,
) -> None:
    ts = fetched_at or now_iso()
    conn.execute(
        """
        INSERT INTO sync_cache_meta (region_id, type_id, kind, fetched_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(region_id, type_id, kind) DO UPDATE SET fetched_at = excluded.fetched_at
        """,
        (region_id, type_id, kind, ts),
    )


def set_sync_cache_timestamp(
    region_id: int,
    type_id: int,
    kind: str,
    fetched_at: str | None = None,
) -> None:
    with _lock:
        conn = get_db()
        _set_sync_cache_timestamp_locked(conn, region_id, type_id, kind, fetched_at)
        conn.commit()


def get_sync_cache_timestamp(
    region_id: int,
    type_id: int,
    kind: str,
) -> str | None:
    with _lock:
        conn = get_db()
        row = conn.execute(
            "SELECT fetched_at FROM sync_cache_meta WHERE region_id = ? AND type_id = ? AND kind = ?",
            (region_id, type_id, kind),
        ).fetchone()
        if row and row["fetched_at"]:
            return str(row["fetched_at"])
        if kind == "orders":
            snap = conn.execute(
                "SELECT MAX(fetched_at) AS latest FROM order_snapshots WHERE region_id = ? AND type_id = ?",
                (region_id, type_id),
            ).fetchone()
            return str(snap["latest"]) if snap and snap["latest"] else None
        return None


def upsert_region_price_quote(type_id: int, quote: dict[str, Any]) -> str:
    fetched_at = str(quote.get("fetchedAt") or now_iso())
    with _lock:
        conn = get_db()
        conn.execute(
            """
            INSERT INTO region_price_quotes (
              type_id, region_id, sell_min, sell_volume, sell_count,
              buy_max, buy_volume, buy_count, fetched_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(type_id, region_id) DO UPDATE SET
              sell_min = excluded.sell_min,
              sell_volume = excluded.sell_volume,
              sell_count = excluded.sell_count,
              buy_max = excluded.buy_max,
              buy_volume = excluded.buy_volume,
              buy_count = excluded.buy_count,
              fetched_at = excluded.fetched_at
            """,
            (
                type_id,
                int(quote["regionId"]),
                quote.get("sellMin"),
                float(quote.get("sellVolume") or 0),
                int(quote.get("sellCount") or 0),
                quote.get("buyMax"),
                float(quote.get("buyVolume") or 0),
                int(quote.get("buyCount") or 0),
                fetched_at,
            ),
        )
        _set_sync_cache_timestamp_locked(conn, int(quote["regionId"]), type_id, "orders", fetched_at)
        conn.commit()
    return fetched_at


def upsert_regions(regions: list[dict[str, Any]]) -> None:
    known_map = {r["regionId"]: r for r in KNOWN_REGIONS}
    k_space = [r for r in regions if 10000000 <= int(r["regionId"]) < 11000000]
    with _lock:
        conn = get_db()
        try:
            conn.execute("BEGIN")
            conn.execute("DELETE FROM regions WHERE region_id < 10000000 OR region_id >= 11000000")
            for r in k_space:
                k = known_map.get(r["regionId"])
                conn.execute(
                    """
                    INSERT INTO regions (region_id, name, hub_name, is_hub)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(region_id) DO UPDATE SET name = excluded.name
                    """,
                    (
                        r["regionId"],
                        r["name"],
                        k.get("hubName") if k else None,
                        1 if k and k.get("isHub") else 0,
                    ),
                )
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def get_compressed_item_name(item_name: str) -> str | None:
    trimmed = item_name.strip()
    if not trimmed:
        return None
    if re.match(r"^batch compressed\b", trimmed, re.IGNORECASE):
        return None
    if re.match(r"^compressed\b", trimmed, re.IGNORECASE):
        return None
    return f"Compressed {trimmed}"


def list_sessions() -> list[dict[str, Any]]:
    with _lock:
        conn = get_db()
        rows = conn.execute(
            """
            SELECT
              s.id, s.name, s.created_at, s.started_at, s.payout_rate,
              s.price_region_id, s.status, s.frozen_at, s.notes, s.compressed_items,
              COUNT(DISTINCT e.id) AS entry_count,
              COUNT(DISTINCT e.character_name) AS pilot_count,
              COUNT(DISTINCT f.id) AS file_count
            FROM fleet_sessions s
            LEFT JOIN loot_entries e ON e.session_id = s.id
            LEFT JOIN source_files f ON f.session_id = s.id
            GROUP BY s.id
            ORDER BY s.created_at DESC
            """
        ).fetchall()

        result: list[dict[str, Any]] = []
        for r in rows:
            try:
                comp = json.loads(r["compressed_items"] or "[]")
                if not isinstance(comp, list):
                    comp = []
            except json.JSONDecodeError:
                comp = []
            result.append(
                {
                    "id": str(r["id"]),
                    "name": str(r["name"]),
                    "createdAt": str(r["created_at"]),
                    "startedAt": str(r["started_at"]),
                    "payoutRate": float(r["payout_rate"]),
                    "priceRegionId": int(r["price_region_id"]),
                    "status": "archived" if r["status"] == "archived" else "active",
                    "frozenAt": str(r["frozen_at"]) if r["frozen_at"] else None,
                    "notes": str(r["notes"] or ""),
                    "compressedItems": [str(x) for x in comp],
                    "entryCount": int(r["entry_count"] or 0),
                    "pilotCount": int(r["pilot_count"] or 0),
                    "fileCount": int(r["file_count"] or 0),
                }
            )
        return result


def _freeze_session_prices_locked(
    conn: sqlite3.Connection, session_id: str, frozen_at: str | None = None
) -> None:
    row = conn.execute(
        "SELECT price_region_id FROM fleet_sessions WHERE id = ?", (session_id,)
    ).fetchone()
    if not row:
        return
    region_id = int(row["price_region_id"])
    flags = get_settings()["excludeFlags"]
    item_rows = conn.execute(
        """
        SELECT e.item_name, COALESCE(e.type_id, t.type_id) AS type_id
        FROM loot_entries e
        LEFT JOIN item_types t ON LOWER(t.name) = LOWER(e.item_name)
        WHERE e.session_id = ?
        """,
        (session_id,),
    ).fetchall()

    unique_items: dict[str, int | None] = {}
    for ir in item_rows:
        name = str(ir["item_name"])
        if name not in unique_items:
            unique_items[name] = int(ir["type_id"]) if ir["type_id"] is not None else None

    prices: dict[str, Any] = {}
    compressed_prices: dict[str, Any] = {}
    for item_name, type_id in unique_items.items():
        prices[item_name] = resolve_best_item_price(region_id, item_name, type_id, flags)
        comp_name = get_compressed_item_name(item_name)
        if comp_name:
            compressed_prices[item_name] = resolve_best_item_price(
                region_id, comp_name, None, flags
            )

    ts = frozen_at or now_iso()
    conn.execute(
        """
        UPDATE fleet_sessions
        SET status = 'archived',
            frozen_at = ?,
            frozen_prices = ?,
            frozen_compressed_prices = ?
        WHERE id = ?
        """,
        (ts, json.dumps(prices), json.dumps(compressed_prices), session_id),
    )


def create_session(
    name: str,
    payout_rate: float | None = None,
    price_region_id: int | None = None,
    notes: str = "",
) -> dict[str, Any]:
    with _lock:
        settings = get_settings()
        conn = get_db()
        sid = uuid.uuid4().hex[:8]
        ts = now_iso()
        rate = float(payout_rate if payout_rate is not None else settings["defaultPayoutRate"])
        region_id = int(
            price_region_id if price_region_id is not None else settings["defaultRegionId"]
        )
        clean_name = name.strip()

        # Auto-freeze all previously active sessions so their payout prices stay locked in history
        active_rows = conn.execute(
            "SELECT id FROM fleet_sessions WHERE status = 'active'"
        ).fetchall()
        for r in active_rows:
            _freeze_session_prices_locked(conn, str(r["id"]), ts)

        conn.execute(
            """
            INSERT INTO fleet_sessions
              (id, name, created_at, started_at, payout_rate, price_region_id, status, notes, compressed_items, frozen_at, frozen_prices, frozen_compressed_prices)
            VALUES (?, ?, ?, ?, ?, ?, 'active', ?, '[]', NULL, NULL, NULL)
            """,
            (sid, clean_name, ts, ts, rate, region_id, notes),
        )
        _save_settings_locked(conn, {"activeSessionId": sid})
        conn.commit()
        return {
            "id": sid,
            "name": clean_name,
            "createdAt": ts,
            "startedAt": ts,
            "payoutRate": rate,
            "priceRegionId": region_id,
            "status": "active",
            "frozenAt": None,
            "notes": notes,
            "compressedItems": [],
            "entryCount": 0,
            "pilotCount": 0,
            "fileCount": 0,
        }


def update_session(session_id: str, patch: dict[str, Any]) -> dict[str, Any] | None:
    with _lock:
        conn = get_db()
        exists = conn.execute(
            "SELECT id, status, frozen_prices FROM fleet_sessions WHERE id = ?", (session_id,)
        ).fetchone()
        if not exists:
            return None

        is_currently_archived = exists["status"] == "archived"
        next_status = (
            ("archived" if patch["status"] == "archived" else "active")
            if "status" in patch and patch["status"] is not None
            else str(exists["status"])
        )

        if patch.get("status") == "archived" and (
            not is_currently_archived or exists["frozen_prices"] is None
        ):
            _freeze_session_prices_locked(conn, session_id)

        fields: list[str] = []
        values: list[Any] = []
        if "name" in patch and patch["name"] is not None:
            fields.append("name = ?")
            values.append(str(patch["name"]).strip())
        if "payoutRate" in patch and patch["payoutRate"] is not None and next_status != "archived":
            fields.append("payout_rate = ?")
            values.append(max(0.0, min(200.0, float(patch["payoutRate"]))))
        if (
            "priceRegionId" in patch
            and patch["priceRegionId"] is not None
            and next_status != "archived"
        ):
            fields.append("price_region_id = ?")
            values.append(int(patch["priceRegionId"]))
        if patch.get("status") == "active":
            fields.extend(
                [
                    "status = ?",
                    "frozen_at = NULL",
                    "frozen_prices = NULL",
                    "frozen_compressed_prices = NULL",
                ]
            )
            values.append("active")
        if "notes" in patch and patch["notes"] is not None:
            fields.append("notes = ?")
            values.append(str(patch["notes"]))
        if isinstance(patch.get("compressedItems"), list) and next_status != "archived":
            seen: set[str] = set()
            clean: list[str] = []
            for raw in patch["compressedItems"]:
                s = str(raw).strip()
                if s and not re.match(r"^batch compressed\b", s, re.IGNORECASE) and s not in seen:
                    seen.add(s)
                    clean.append(s)
            fields.append("compressed_items = ?")
            values.append(json.dumps(clean))

        if fields:
            values.append(session_id)
            conn.execute(
                f"UPDATE fleet_sessions SET {', '.join(fields)} WHERE id = ?",
                values,
            )
        conn.commit()

        for s in list_sessions():
            if s["id"] == session_id:
                return s
        return None


def delete_session(session_id: str, delete_files: bool) -> dict[str, Any]:
    with _lock:
        conn = get_db()
        files = conn.execute(
            "SELECT stored_path FROM source_files WHERE session_id = ?", (session_id,)
        ).fetchall()
        cur = conn.execute("DELETE FROM fleet_sessions WHERE id = ?", (session_id,))
        conn.commit()
        if cur.rowcount == 0:
            return {"deleted": False, "filesRemoved": 0}

        files_removed = 0
        if delete_files:
            resolved_root = IMPORTED_LOGS_DIR.resolve()
            for f in files:
                target = Path(f["stored_path"]).resolve()
                try:
                    target.relative_to(resolved_root)
                except ValueError:
                    continue
                if target.is_file():
                    try:
                        target.unlink()
                        files_removed += 1
                    except OSError:
                        pass
            session_dir = (IMPORTED_LOGS_DIR / session_id).resolve()
            try:
                session_dir.relative_to(resolved_root)
                if session_dir.is_dir() and not any(session_dir.iterdir()):
                    session_dir.rmdir()
            except (ValueError, OSError):
                pass

        settings = get_settings()
        if settings["activeSessionId"] == session_id:
            remaining = list_sessions()
            update_settings({"activeSessionId": remaining[0]["id"] if remaining else None})

        return {"deleted": True, "filesRemoved": files_removed}


def is_order_excluded(
    security_status: float | None,
    is_player_structure: bool,
    flags: dict[str, bool],
) -> bool:
    if flags.get("playerStations") and is_player_structure:
        return True
    if flags.get("npcStations") and not is_player_structure:
        return True
    if security_status is not None:
        if flags.get("highsec") and security_status >= 0.45:
            return True
        if flags.get("lowsec") and 0.0 < security_status < 0.45:
            return True
        if flags.get("nullsec") and security_status <= 0.0:
            return True
    return False


def resolve_best_item_price(
    region_id: int,
    item_name: str,
    type_id: int | None,
    exclude_flags: dict[str, bool],
) -> dict[str, Any]:
    with _lock:
        conn = get_db()
        if not type_id:
            found = conn.execute(
                "SELECT type_id FROM item_types WHERE LOWER(name) = LOWER(?)",
                (item_name,),
            ).fetchone()
            if found:
                type_id = int(found["type_id"])

        if not type_id:
            return {
                "itemName": item_name,
                "typeId": None,
                "regionId": region_id,
                "unitPrice": None,
                "source": "none",
                "updatedAt": None,
            }

        # Strictly use highest filtered live buy order snapshot for mining payout
        latest = conn.execute(
            "SELECT MAX(fetched_at) AS max_at FROM order_snapshots WHERE region_id = ? AND type_id = ?",
            (region_id, type_id),
        ).fetchone()
        max_at = latest["max_at"] if latest else None
        if max_at:
            orders = conn.execute(
                """
                SELECT is_buy, price, security_status, is_player_structure
                FROM order_snapshots
                WHERE region_id = ? AND type_id = ? AND fetched_at = ? AND is_buy = 1
                """,
                (region_id, type_id, max_at),
            ).fetchall()
            buys = [
                float(o["price"])
                for o in orders
                if not is_order_excluded(
                    o["security_status"], o["is_player_structure"] == 1, exclude_flags
                )
            ]
            if buys:
                return {
                    "itemName": item_name,
                    "typeId": type_id,
                    "regionId": region_id,
                    "unitPrice": max(buys),
                    "source": "order_buy",
                    "updatedAt": str(max_at),
                }

        return {
            "itemName": item_name,
            "typeId": type_id,
            "regionId": region_id,
            "unitPrice": None,
            "source": "none",
            "updatedAt": None,
        }


def get_session_detail(
    session_id: str, exclude_flags: dict[str, bool] | None = None
) -> dict[str, Any] | None:
    session = next((s for s in list_sessions() if s["id"] == session_id), None)
    if not session:
        return None
    with _lock:
        conn = get_db()
        entry_rows = conn.execute(
            """
            SELECT
              e.id, e.session_id, e.timestamp, e.character_name,
              COALESCE(e.character_id, c.character_id) AS character_id,
              e.item_name,
              COALESCE(e.type_id, t.type_id) AS type_id,
              e.item_group, e.quantity, e.source_file
            FROM loot_entries e
            LEFT JOIN characters c ON LOWER(c.character_name) = LOWER(e.character_name)
            LEFT JOIN item_types t ON LOWER(t.name) = LOWER(e.item_name)
            WHERE e.session_id = ?
            ORDER BY e.timestamp DESC, e.character_name ASC
            """,
            (session_id,),
        ).fetchall()

        entries = [
            {
                "id": str(r["id"]),
                "sessionId": str(r["session_id"]),
                "timestamp": str(r["timestamp"]),
                "characterName": str(r["character_name"]),
                "characterId": int(r["character_id"]) if r["character_id"] is not None else None,
                "itemName": str(r["item_name"]),
                "typeId": int(r["type_id"]) if r["type_id"] is not None else None,
                "itemGroup": str(r["item_group"] or ""),
                "quantity": float(r["quantity"]),
                "sourceFile": str(r["source_file"]),
            }
            for r in entry_rows
        ]

        file_rows = conn.execute(
            """
            SELECT id, session_id, original_name, stored_path, imported_at, entry_count
            FROM source_files
            WHERE session_id = ?
            ORDER BY imported_at DESC
            """,
            (session_id,),
        ).fetchall()
        source_files = [
            {
                "id": str(r["id"]),
                "sessionId": str(r["session_id"]),
                "originalName": str(r["original_name"]),
                "storedPath": str(r["stored_path"]),
                "importedAt": str(r["imported_at"]),
                "entryCount": int(r["entry_count"]),
            }
            for r in file_rows
        ]

        if session["status"] == "archived":
            frow = conn.execute(
                "SELECT frozen_prices, frozen_compressed_prices FROM fleet_sessions WHERE id = ?",
                (session_id,),
            ).fetchone()
            if frow and frow["frozen_prices"]:
                try:
                    fp = json.loads(frow["frozen_prices"])
                    fcp = (
                        json.loads(frow["frozen_compressed_prices"])
                        if frow["frozen_compressed_prices"]
                        else {}
                    )
                    if isinstance(fp, dict):
                        return {
                            "session": session,
                            "entries": entries,
                            "sourceFiles": source_files,
                            "prices": fp,
                            "compressedPrices": fcp if isinstance(fcp, dict) else {},
                        }
                except json.JSONDecodeError:
                    pass

        flags = exclude_flags if exclude_flags is not None else get_settings()["excludeFlags"]
        unique_items: dict[str, int | None] = {}
        for e in entries:
            if e["itemName"] not in unique_items:
                unique_items[e["itemName"]] = e["typeId"]

        prices: dict[str, Any] = {}
        compressed_prices: dict[str, Any] = {}
        for item_name, type_id in unique_items.items():
            prices[item_name] = resolve_best_item_price(
                session["priceRegionId"], item_name, type_id, flags
            )
            comp_name = get_compressed_item_name(item_name)
            if comp_name:
                compressed_prices[item_name] = resolve_best_item_price(
                    session["priceRegionId"], comp_name, None, flags
                )

        return {
            "session": session,
            "entries": entries,
            "sourceFiles": source_files,
            "prices": prices,
            "compressedPrices": compressed_prices,
        }


def insert_loot_entries(
    session_id: str,
    original_name: str,
    stored_path: str,
    entries: list[dict[str, Any]],
) -> tuple[int, int]:
    added = 0
    duplicates = 0
    with _lock:
        conn = get_db()
        try:
            conn.execute("BEGIN")
            for e in entries:
                scoped_id = hashlib.sha256(
                    f"{session_id}|{e['id']}".encode("utf-8")
                ).hexdigest()[:20]
                cur = conn.execute(
                    """
                    INSERT OR IGNORE INTO loot_entries
                      (id, session_id, timestamp, character_name, item_name, item_group, quantity, source_file)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        scoped_id,
                        session_id,
                        e["timestamp"],
                        e["characterName"],
                        e["itemName"],
                        e["itemGroup"],
                        e["quantity"],
                        original_name,
                    ),
                )
                if cur.rowcount > 0:
                    added += 1
                else:
                    duplicates += 1

            conn.execute(
                """
                INSERT INTO source_files (id, session_id, original_name, stored_path, imported_at, entry_count)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (uuid.uuid4().hex[:10], session_id, original_name, stored_path, now_iso(), added),
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise
    return added, duplicates


def upsert_character_ids(items: list[dict[str, Any]]) -> None:
    ts = now_iso()
    with _lock:
        conn = get_db()
        try:
            conn.execute("BEGIN")
            for it in items:
                conn.execute(
                    """
                    INSERT INTO characters (character_name, character_id, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(character_name) DO UPDATE SET
                      character_id = excluded.character_id,
                      updated_at = excluded.updated_at
                    """,
                    (it["name"], it["id"], ts),
                )
                conn.execute(
                    "UPDATE loot_entries SET character_id = ? WHERE LOWER(character_name) = LOWER(?)",
                    (it["id"], it["name"]),
                )
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def upsert_item_types(items: list[dict[str, Any]]) -> None:
    ts = now_iso()
    with _lock:
        conn = get_db()
        try:
            conn.execute("BEGIN")
            for it in items:
                conn.execute(
                    """
                    INSERT INTO item_types (type_id, name, market_group_id, updated_at)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(type_id) DO UPDATE SET
                      name = excluded.name,
                      market_group_id = COALESCE(excluded.market_group_id, item_types.market_group_id),
                      updated_at = excluded.updated_at
                    """,
                    (it["typeId"], it["name"], it.get("marketGroupId"), ts),
                )
                conn.execute(
                    "UPDATE loot_entries SET type_id = ? WHERE LOWER(item_name) = LOWER(?)",
                    (it["typeId"], it["name"]),
                )
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def upsert_market_groups(groups: list[dict[str, Any]]) -> None:
    ts = now_iso()
    with _lock:
        conn = get_db()
        try:
            conn.execute("BEGIN")
            for g in groups:
                conn.execute(
                    """
                    INSERT INTO market_groups
                      (market_group_id, parent_group_id, name, description, has_types, loaded, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(market_group_id) DO UPDATE SET
                      parent_group_id = excluded.parent_group_id,
                      name = excluded.name,
                      description = excluded.description,
                      has_types = excluded.has_types,
                      loaded = excluded.loaded,
                      updated_at = excluded.updated_at
                    """,
                    (
                        g["marketGroupId"],
                        g.get("parentGroupId"),
                        g["name"],
                        g.get("description", ""),
                        1 if g.get("hasTypes") else 0,
                        1 if g.get("loaded") else 0,
                        ts,
                    ),
                )
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def list_market_groups() -> list[dict[str, Any]]:
    with _lock:
        conn = get_db()
        rows = conn.execute(
            """
            SELECT
              g.market_group_id, g.parent_group_id, g.name, g.description, g.has_types, g.loaded,
              (SELECT COUNT(*) FROM market_groups c WHERE c.parent_group_id = g.market_group_id) AS child_count,
              (SELECT COUNT(*) FROM item_types t WHERE t.market_group_id = g.market_group_id) AS type_count
            FROM market_groups g
            ORDER BY g.name ASC
            """
        ).fetchall()
        return [
            {
                "marketGroupId": int(r["market_group_id"]),
                "parentGroupId": int(r["parent_group_id"]) if r["parent_group_id"] is not None else None,
                "name": str(r["name"]),
                "description": str(r["description"] or ""),
                "hasTypes": r["has_types"] == 1,
                "loaded": r["loaded"] == 1,
                "childCount": int(r["child_count"] or 0),
                "typeCount": int(r["type_count"] or 0),
            }
            for r in rows
        ]


def get_descendant_group_ids(root_group_id: int) -> list[int]:
    children: dict[int, list[int]] = {}
    for g in list_market_groups():
        pid = g["parentGroupId"]
        if pid is not None:
            children.setdefault(pid, []).append(g["marketGroupId"])
    result: list[int] = []
    queue = [root_group_id]
    seen: set[int] = set()
    while queue:
        gid = queue.pop(0)
        if gid in seen:
            continue
        seen.add(gid)
        result.append(gid)
        queue.extend(children.get(gid, []))
    return result


def _enrich_market_item_locked(
    conn: sqlite3.Connection,
    type_id: int,
    name: str,
    market_group_id: int | None,
    group_name: str | None,
    region_id: int,
    exclude_flags: dict[str, bool],
) -> dict[str, Any]:
    hist = list(reversed(_get_item_price_history_locked(conn, region_id, type_id, 30)))

    def avg_of(rows: list[dict[str, Any]]) -> float | None:
        if not rows:
            return None
        return sum(float(r["average"]) for r in rows) / len(rows)

    def median_of(rows: list[dict[str, Any]]) -> float | None:
        vals = sorted(
            float(r["average"])
            for r in rows
            if float(r["average"]) > 0
        )
        if not vals:
            return None
        mid = len(vals) // 2
        if len(vals) % 2 == 0:
            return (vals[mid - 1] + vals[mid]) / 2.0
        return vals[mid]

    latest = conn.execute(
        "SELECT MAX(fetched_at) AS max_at FROM order_snapshots WHERE region_id = ? AND type_id = ?",
        (region_id, type_id),
    ).fetchone()
    max_at = latest["max_at"] if latest else None

    sell_min: float | None = None
    buy_max: float | None = None
    order_count = 0
    if max_at:
        orders = conn.execute(
            """
            SELECT is_buy, price, security_status, is_player_structure
            FROM order_snapshots
            WHERE region_id = ? AND type_id = ? AND fetched_at = ?
            """,
            (region_id, type_id, max_at),
        ).fetchall()
        filtered = [
            o
            for o in orders
            if not is_order_excluded(
                o["security_status"], o["is_player_structure"] == 1, exclude_flags
            )
        ]
        order_count = len(filtered)
        sells = [float(o["price"]) for o in filtered if o["is_buy"] == 0]
        buys = [float(o["price"]) for o in filtered if o["is_buy"] == 1]
        if sells:
            sell_min = min(sells)
        if buys:
            buy_max = max(buys)

    item: dict[str, Any] = {
        "typeId": type_id,
        "name": name,
        "marketGroupId": market_group_id,
        "latestAvg": float(hist[0]["average"]) if hist else None,
        "avg5d": avg_of(hist[:5]),
        "avg15d": avg_of(hist[:15]),
        "avg30d": avg_of(hist),
        "median5d": median_of(hist[:5]),
        "median30d": median_of(hist),
        "latestVolume": float(hist[0]["volume"]) if hist else None,
        "historyDays": len(hist),
        "lastHistoryDate": str(hist[0]["date"]) if hist else None,
        "lastSnapshotAt": str(max_at) if max_at else None,
        "sellMin": sell_min,
        "buyMax": buy_max,
        "orderCount": order_count,
    }
    if group_name:
        item["groupName"] = group_name
    return item


def search_market_items(
    query: str = "",
    group_id: int | None = None,
    type_ids: list[int] | None = None,
    region_id: int = 10000002,
    exclude_flags: dict[str, bool] | None = None,
    limit: int = 200,
) -> list[dict[str, Any]]:
    flags = exclude_flags if exclude_flags is not None else DEFAULT_EXCLUDE_FLAGS
    cap = min(max(1, limit), 500)
    where: list[str] = []
    args: list[Any] = []
    clean_ids: list[int] = []
    if type_ids is not None:
        seen: set[int] = set()
        for tid in type_ids:
            if tid > 0 and tid not in seen:
                seen.add(tid)
                clean_ids.append(tid)
        clean_ids = clean_ids[:50]
        if not clean_ids:
            return []
        where.append(f"t.type_id IN ({','.join('?' for _ in clean_ids)})")
        args.extend(clean_ids)
    if query.strip():
        where.append("LOWER(t.name) LIKE LOWER(?)")
        args.append(f"%{query.strip()}%")
    if group_id is not None:
        ids = get_descendant_group_ids(group_id)
        if not ids:
            return []
        where.append(f"t.market_group_id IN ({','.join('?' for _ in ids)})")
        args.extend(ids)

    where_sql = f"WHERE {' AND '.join(where)}" if where else ""
    with _lock:
        conn = get_db()
        rows = conn.execute(
            f"""
            SELECT t.type_id, t.name, t.market_group_id, g.name AS group_name
            FROM item_types t
            LEFT JOIN market_groups g ON g.market_group_id = t.market_group_id
            {where_sql}
            ORDER BY t.name ASC
            LIMIT ?
            """,
            [*args, cap],
        ).fetchall()
        items = [
            _enrich_market_item_locked(
                conn,
                int(r["type_id"]),
                str(r["name"]),
                int(r["market_group_id"]) if r["market_group_id"] is not None else None,
                r["group_name"],
                region_id,
                flags,
            )
            for r in rows
        ]
        if clean_ids:
            order = {tid: idx for idx, tid in enumerate(clean_ids)}
            items.sort(key=lambda item: order.get(int(item["typeId"]), 9999))
        return items


def get_market_item_by_id(
    type_id: int, region_id: int, exclude_flags: dict[str, bool]
) -> dict[str, Any] | None:
    with _lock:
        conn = get_db()
        r = conn.execute(
            """
            SELECT t.type_id, t.name, t.market_group_id, g.name AS group_name
            FROM item_types t
            LEFT JOIN market_groups g ON g.market_group_id = t.market_group_id
            WHERE t.type_id = ?
            """,
            (type_id,),
        ).fetchone()
        if not r:
            return None
        return _enrich_market_item_locked(
            conn,
            int(r["type_id"]),
            str(r["name"]),
            int(r["market_group_id"]) if r["market_group_id"] is not None else None,
            r["group_name"],
            region_id,
            exclude_flags,
        )


def _get_live_daily_history_points_locked(
    conn: sqlite3.Connection, region_id: int, type_id: int
) -> list[dict[str, Any]]:
    cutoff_iso = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat().replace("+00:00", "Z")
    rows = conn.execute(
        """
        SELECT
          substr(fetched_at, 1, 10) AS day,
          fetched_at,
          MIN(CASE WHEN is_buy = 0 THEN price END) AS sell_min,
          MAX(CASE WHEN is_buy = 1 THEN price END) AS buy_max,
          SUM(volume_remain) AS total_vol,
          COUNT(*) AS order_cnt
        FROM order_snapshots
        WHERE region_id = ? AND type_id = ? AND fetched_at >= ?
        GROUP BY day, fetched_at
        ORDER BY day ASC, fetched_at ASC
        """,
        (region_id, type_id, cutoff_iso),
    ).fetchall()

    if not rows:
        return []

    by_day: dict[str, dict[str, Any]] = {}
    for r in rows:
        sell = float(r["sell_min"]) if r["sell_min"] is not None and float(r["sell_min"]) > 0 else None
        buy = float(r["buy_max"]) if r["buy_max"] is not None and float(r["buy_max"]) > 0 else None
        if sell is not None and buy is not None:
            mid = (sell + buy) / 2.0
        else:
            mid = sell if sell is not None else buy
        if mid is None or mid <= 0:
            continue

        day = str(r["day"])
        bucket = by_day.get(day)
        if bucket is None:
            bucket = {"mids": [], "highs": [], "lows": [], "maxVol": 0.0, "maxCount": 0}
            by_day[day] = bucket
        bucket["mids"].append(mid)
        bucket["highs"].append(sell if sell is not None else (buy if buy is not None else mid))
        bucket["lows"].append(buy if buy is not None else (sell if sell is not None else mid))
        vol = float(r["total_vol"] or 0)
        if vol > bucket["maxVol"]:
            bucket["maxVol"] = vol
        cnt = int(r["order_cnt"] or 0)
        if cnt > bucket["maxCount"]:
            bucket["maxCount"] = cnt

    return [
        {
            "date": date_str,
            "average": sum(b["mids"]) / len(b["mids"]),
            "highest": max(b["highs"]),
            "lowest": min(b["lows"]),
            "volume": b["maxVol"],
            "orderCount": b["maxCount"],
            "source": "live",
        }
        for date_str, b in by_day.items()
    ]


def _get_item_price_history_locked(
    conn: sqlite3.Connection, region_id: int, type_id: int, max_days: int = 500
) -> list[dict[str, Any]]:
    cutoff_500 = (datetime.now(timezone.utc) - timedelta(days=500)).strftime("%Y-%m-%d")
    rows = conn.execute(
        """
        SELECT date, average, highest, lowest, volume, order_count
        FROM price_history
        WHERE region_id = ? AND type_id = ? AND date >= ?
        ORDER BY date DESC LIMIT ?
        """,
        (region_id, type_id, cutoff_500, max_days),
    ).fetchall()

    by_date: dict[str, dict[str, Any]] = {}
    for r in rows:
        d = str(r["date"])
        by_date[d] = {
            "date": d,
            "average": float(r["average"]),
            "highest": float(r["highest"]),
            "lowest": float(r["lowest"]),
            "volume": float(r["volume"]),
            "orderCount": int(r["order_count"]),
            "source": "history",
        }

    # Fill missing days within the last 30 days using live order_snapshots
    for pt in _get_live_daily_history_points_locked(conn, region_id, type_id):
        if pt["date"] not in by_date and pt["date"] >= cutoff_500:
            by_date[pt["date"]] = pt

    merged = sorted(by_date.values(), key=lambda x: x["date"])
    if len(merged) > max_days:
        return merged[-max_days:]
    return merged


def get_item_price_history(
    region_id: int, type_id: int, max_days: int = 500
) -> list[dict[str, Any]]:
    with _lock:
        conn = get_db()
        return _get_item_price_history_locked(conn, region_id, type_id, max_days)


def save_price_history(
    region_id: int, type_id: int, rows: list[dict[str, Any]]
) -> None:
    cutoff_str = (datetime.now(timezone.utc) - timedelta(days=500)).strftime("%Y-%m-%d")
    with _lock:
        conn = get_db()
        try:
            conn.execute("BEGIN")
            for r in rows:
                if r["date"] >= cutoff_str:
                    conn.execute(
                        """
                        INSERT INTO price_history
                          (region_id, type_id, date, average, highest, lowest, volume, order_count)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(region_id, type_id, date) DO UPDATE SET
                          average = excluded.average,
                          highest = excluded.highest,
                          lowest = excluded.lowest,
                          volume = excluded.volume,
                          order_count = excluded.order_count
                        """,
                        (
                            region_id,
                            type_id,
                            r["date"],
                            r["average"],
                            r["highest"],
                            r["lowest"],
                            r["volume"],
                            r["orderCount"],
                        ),
                    )
            conn.execute(
                "DELETE FROM price_history WHERE region_id = ? AND type_id = ? AND date < ?",
                (region_id, type_id, cutoff_str),
            )
            _set_sync_cache_timestamp_locked(conn, region_id, type_id, "history")
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def get_history_coverage(region_id: int, type_id: int) -> dict[str, Any]:
    cutoff_str = (datetime.now(timezone.utc) - timedelta(days=30)).strftime("%Y-%m-%d")
    with _lock:
        conn = get_db()
        r = conn.execute(
            """
            SELECT COUNT(*) AS cnt, MAX(date) AS latest
            FROM price_history
            WHERE region_id = ? AND type_id = ? AND date >= ?
            """,
            (region_id, type_id, cutoff_str),
        ).fetchone()
        return {"count": int(r["cnt"] or 0), "latestDate": r["latest"]}


def save_order_snapshot(
    region_id: int, type_id: int, fetched_at: str, orders: list[dict[str, Any]]
) -> None:
    cutoff_iso = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat().replace("+00:00", "Z")
    with _lock:
        conn = get_db()
        try:
            conn.execute("BEGIN")
            conn.executemany(
                """
                INSERT INTO order_snapshots
                  (region_id, type_id, fetched_at, is_buy, price, volume_remain, location_id, system_id, security_status, is_player_structure)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        region_id,
                        type_id,
                        fetched_at,
                        1 if o["isBuy"] else 0,
                        o["price"],
                        o["volumeRemain"],
                        o["locationId"],
                        o["systemId"],
                        o["securityStatus"],
                        1 if o["isPlayerStructure"] else 0,
                    )
                    for o in orders
                ],
            )
            conn.execute("DELETE FROM order_snapshots WHERE fetched_at < ?", (cutoff_iso,))
            _set_sync_cache_timestamp_locked(conn, region_id, type_id, "orders", fetched_at)
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def get_item_snapshots(
    region_id: int, type_id: int, exclude_flags: dict[str, bool]
) -> dict[str, Any]:
    with _lock:
        conn = get_db()
        rows = conn.execute(
            """
            SELECT
              o.fetched_at, o.is_buy, o.price, o.volume_remain,
              o.location_id, o.system_id, o.security_status, o.is_player_structure,
              st.name AS station_name
            FROM order_snapshots o
            LEFT JOIN stations st ON st.location_id = o.location_id
            WHERE o.region_id = ? AND o.type_id = ?
            ORDER BY o.fetched_at ASC
            """,
            (region_id, type_id),
        ).fetchall()

    grouped: dict[str, list[sqlite3.Row]] = {}
    for r in rows:
        grouped.setdefault(str(r["fetched_at"]), []).append(r)

    snapshots = []
    for fetched_at, lst in grouped.items():
        filtered = [
            o
            for o in lst
            if not is_order_excluded(
                o["security_status"], o["is_player_structure"] == 1, exclude_flags
            )
        ]
        sells = [float(o["price"]) for o in filtered if o["is_buy"] == 0]
        buys = [float(o["price"]) for o in filtered if o["is_buy"] == 1]
        snapshots.append(
            {
                "fetchedAt": fetched_at,
                "sellMin": min(sells) if sells else None,
                "buyMax": max(buys) if buys else None,
                "sellAvg": sum(sells) / len(sells) if sells else None,
                "buyAvg": sum(buys) / len(buys) if buys else None,
                "orderCount": len(filtered),
                "totalVolume": sum(int(o["volume_remain"]) for o in filtered),
            }
        )

    if not grouped:
        return {
            "snapshots": [],
            "topSellOrders": [],
            "topBuyOrders": [],
            "latestSummary": {
                "sellMin": None,
                "buyMax": None,
                "orderCount": 0,
                "excludedCount": 0,
                "totalCount": 0,
                "lastFetchedAt": None,
            },
        }

    last_fetched_at = list(grouped.keys())[-1]
    raw_last = grouped[last_fetched_at]
    filtered_last = [
        o
        for o in raw_last
        if not is_order_excluded(
            o["security_status"], o["is_player_structure"] == 1, exclude_flags
        )
    ]

    def to_book_entry(o: sqlite3.Row) -> dict[str, Any]:
        is_player = o["is_player_structure"] == 1
        st_name = o["station_name"] or (
            f"Player Structure #{o['location_id']}"
            if is_player
            else f"Station #{o['location_id']}"
        )
        return {
            "price": float(o["price"]),
            "volumeRemain": int(o["volume_remain"]),
            "locationId": int(o["location_id"]),
            "stationName": st_name,
            "systemId": int(o["system_id"]),
            "securityStatus": float(o["security_status"]) if o["security_status"] is not None else None,
            "isPlayerStructure": is_player,
            "isBuy": o["is_buy"] == 1,
        }

    sell_rows = [o for o in filtered_last if o["is_buy"] == 0]
    buy_rows = [o for o in filtered_last if o["is_buy"] == 1]
    top_sells = [to_book_entry(o) for o in sorted(sell_rows, key=lambda x: float(x["price"]))[:25]]
    top_buys = [to_book_entry(o) for o in sorted(buy_rows, key=lambda x: float(x["price"]), reverse=True)[:25]]

    sells = [float(o["price"]) for o in sell_rows]
    buys = [float(o["price"]) for o in buy_rows]
    return {
        "snapshots": snapshots,
        "topSellOrders": top_sells,
        "topBuyOrders": top_buys,
        "latestSummary": {
            "sellMin": min(sells) if sells else None,
            "buyMax": max(buys) if buys else None,
            "orderCount": len(filtered_last),
            "excludedCount": len(raw_last) - len(filtered_last),
            "totalCount": len(raw_last),
            "lastFetchedAt": last_fetched_at,
        },
    }


def get_cached_station_names(location_ids: list[int]) -> dict[int, str]:
    unique = list(dict.fromkeys(location_ids))
    result: dict[int, str] = {}
    if not unique:
        return result
    with _lock:
        conn = get_db()
        for i in range(0, len(unique), 400):
            chunk = unique[i : i + 400]
            rows = conn.execute(
                f"SELECT location_id, name FROM stations WHERE location_id IN ({','.join('?' for _ in chunk)})",
                chunk,
            ).fetchall()
            for r in rows:
                result[int(r["location_id"])] = str(r["name"])
    return result


def upsert_station_names(items: list[dict[str, Any]]) -> None:
    if not items:
        return
    ts = now_iso()
    with _lock:
        conn = get_db()
        try:
            conn.execute("BEGIN")
            conn.executemany(
                """
                INSERT INTO stations (location_id, name, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(location_id) DO UPDATE SET
                  name = excluded.name,
                  updated_at = excluded.updated_at
                """,
                [(it["locationId"], it["name"], ts) for it in items],
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def get_cached_system_security(system_id: int) -> float | None:
    with _lock:
        conn = get_db()
        r = conn.execute(
            "SELECT security_status FROM solar_systems WHERE system_id = ?", (system_id,)
        ).fetchone()
        return float(r["security_status"]) if r else None


def upsert_system_security(items: list[dict[str, Any]]) -> None:
    if not items:
        return
    ts = now_iso()
    with _lock:
        conn = get_db()
        try:
            conn.execute("BEGIN")
            conn.executemany(
                """
                INSERT INTO solar_systems (system_id, security_status, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(system_id) DO UPDATE SET
                  security_status = excluded.security_status,
                  updated_at = excluded.updated_at
                """,
                [(it["systemId"], it["securityStatus"], ts) for it in items],
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def get_db_market_stats() -> dict[str, Any]:
    with _lock:
        conn = get_db()
        groups = conn.execute(
            "SELECT COUNT(*) AS c, MAX(updated_at) AS u FROM market_groups"
        ).fetchone()
        types = conn.execute("SELECT COUNT(*) AS c FROM item_types").fetchone()
        hist = conn.execute("SELECT COUNT(*) AS c FROM price_history").fetchone()
        snaps = conn.execute("SELECT COUNT(*) AS c FROM order_snapshots").fetchone()
        return {
            "groupsLoaded": int(groups["c"] or 0),
            "typesLoaded": int(types["c"] or 0),
            "historyRows": int(hist["c"] or 0),
            "snapshotRows": int(snaps["c"] or 0),
            "lastGroupSync": groups["u"],
        }


def _seed_demo_if_empty_locked(conn: sqlite3.Connection) -> None:
    sample_file = SAMPLE_LOGS_DIR / "example-fleet-loot.txt"
    if not sample_file.exists():
        content = "\n".join(
            [
                "Time\tCharacter\tItem Type\tQuantity\tItem Group",
                "2026.11.19 18:12:04\tAres Vaion\tVeldspar\t1024\tOre",
                "2026.11.19 18:18:31\tAres Vaion\tScordite\t5116\tOre",
                "2026.11.19 18:24:10\tAres Vaion\tPyroxeres\t38065\tOre",
                "2026.11.19 18:27:45\tAris Vaion\tVeldspar\t34701\tOre",
                "2026.11.19 18:31:02\tAris Vaion\tScordite\t429253\tOre",
                "2026.11.19 18:35:19\tAron Vaion\tVeldspar\t36797\tOre",
                "2026.11.19 18:39:42\tAron Vaion\tScordite\t400164\tOre",
                "2026.11.19 18:41:08\tHadako Sokar\tVeldspar\t108531\tOre",
                "2026.11.19 18:42:50\tHadako Sokar\tScordite\t34105\tOre",
                "2026.11.19 18:43:12\tHadako Sokar\tPyroxeres\t9719\tOre",
                "2026.11.19 18:45:01\tSnake91\tPyroxeres\t144\tOre",
                "2026.11.19 18:46:33\tTian Todako\tVeldspar\t73732\tOre",
                "2026.11.19 18:47:15\tTian Todako\tScordite\t62006\tOre",
                "2026.11.19 18:48:20\tTian Todako\tPyroxeres\t79951\tOre",
                "2026.11.19 18:49:04\tTroy Priester\tVeldspar\t26014\tOre",
                "2026.11.19 18:49:44\tTroy Priester\tScordite\t252088\tOre",
                "2026.11.19 18:50:11\tTroy Priester\tPlagioclase\t70874\tOre",
            ]
        )
        sample_file.write_text(content, encoding="utf-8")

    count_row = conn.execute("SELECT COUNT(*) AS c FROM fleet_sessions").fetchone()
    if int(count_row["c"]) == 0:
        sid = "fleet-01"
        ts = now_iso()
        conn.execute(
            """
            INSERT INTO fleet_sessions
              (id, name, created_at, started_at, payout_rate, price_region_id, status, notes, compressed_items)
            VALUES (?, ?, ?, ?, 90, 10000002, 'active', ?, '[]')
            """,
            (sid, "Mining Fleet", ts, ts, "Standard-Session für eingehende Loot-History-Exports."),
        )
        conn.execute(
            """
            INSERT INTO settings (key, value) VALUES ('activeSessionId', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """,
            (json.dumps(sid),),
        )
        conn.commit()
