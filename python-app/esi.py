"""EVE Online ESI client with rate-limit protection and delta caching (stdlib only)."""

from __future__ import annotations

import json
import threading
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

import db

ESI_BASE = "https://esi.evetech.net/latest"
USER_AGENT = "EVE-Fleet-Loot-Dashboard/1.0 (local-python-tool)"
PLAYER_STRUCTURE_THRESHOLD = 1_000_000_000_000
CONCURRENCY = 4
MARKET_ORDERS_TTL_SEC = 5 * 60
MARKET_HISTORY_TTL_SEC = 24 * 60 * 60

_emit: Callable[[dict[str, Any]], None] = lambda _ev: None
_state_lock = threading.Lock()
_abort_event = threading.Event()
_error_limit_remain: int | None = None
_error_limit_reset: int | None = None

_sync_status: dict[str, Any] = {
    "running": False,
    "total": 0,
    "completed": 0,
    "skipped": 0,
    "failed": 0,
    "currentItem": "",
    "errorLimitRemain": None,
    "errorLimitReset": None,
    "lastError": None,
    "finishedAt": None,
}


def set_esi_emitter(fn: Callable[[dict[str, Any]], None]) -> None:
    global _emit
    _emit = fn


def get_sync_status() -> dict[str, Any]:
    with _state_lock:
        return {
            **_sync_status,
            "errorLimitRemain": _error_limit_remain,
            "errorLimitReset": _error_limit_reset,
        }


def get_esi_stats() -> dict[str, Any]:
    return {
        "errorLimitRemain": _error_limit_remain,
        "errorLimitReset": _error_limit_reset,
        **db.get_db_market_stats(),
    }


def abort_active_sync() -> None:
    _abort_event.set()


def _esi_request(
    path_with_query: str,
    method: str = "GET",
    body: Any = None,
    cancel: threading.Event | None = None,
) -> tuple[int, Any, dict[str, str]]:
    global _error_limit_remain, _error_limit_reset

    if cancel and cancel.is_set():
        raise RuntimeError("Abgebrochen")

    if (
        _error_limit_remain is not None
        and _error_limit_remain < 15
        and _error_limit_reset
        and _error_limit_reset > 0
    ):
        wait_s = min(_error_limit_reset, 60)
        if cancel:
            if cancel.wait(wait_s):
                raise RuntimeError("Abgebrochen")
        else:
            threading.Event().wait(wait_s)

    url = f"{ESI_BASE}{path_with_query}"
    headers = {"Accept": "application/json", "User-Agent": USER_AGENT}
    data_bytes = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data_bytes = json.dumps(body).encode("utf-8")

    req = urllib.request.Request(url, data=data_bytes, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            if "x-esi-error-limit-remain" in resp_headers:
                _error_limit_remain = int(resp_headers["x-esi-error-limit-remain"])
            if "x-esi-error-limit-reset" in resp_headers:
                _error_limit_reset = int(resp_headers["x-esi-error-limit-reset"])
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw) if raw else None, resp_headers
    except urllib.error.HTTPError as err:
        resp_headers = {k.lower(): v for k, v in err.headers.items()} if err.headers else {}
        if "x-esi-error-limit-remain" in resp_headers:
            _error_limit_remain = int(resp_headers["x-esi-error-limit-remain"])
        if "x-esi-error-limit-reset" in resp_headers:
            _error_limit_reset = int(resp_headers["x-esi-error-limit-reset"])
        if err.code in (420, 429):
            retry_s = resp_headers.get("retry-after") or resp_headers.get(
                "x-esi-error-limit-reset"
            ) or "15"
            raise RuntimeError(
                f"ESI Rate-Limit erreicht (HTTP {err.code}). Bitte {retry_s}s warten."
            ) from err
        if err.code == 404:
            return 404, None, resp_headers
        raise RuntimeError(f"ESI HTTP {err.code} bei {path_with_query}") from err


def _resolve_universe_names(
    ids: list[int], cancel: threading.Event | None = None
) -> dict[int, str]:
    unique = list(dict.fromkeys(i for i in ids if isinstance(i, int) and i > 0))
    result: dict[int, str] = {}
    for i in range(0, len(unique), 500):
        chunk = unique[i : i + 500]
        _, data, _ = _esi_request("/universe/names/", method="POST", body=chunk, cancel=cancel)
        if isinstance(data, list):
            for row in data:
                result[int(row["id"])] = str(row["name"])
    return result


def resolve_names_via_esi(names: list[str]) -> dict[str, list[dict[str, Any]]]:
    unique = list(dict.fromkeys(n.strip() for n in names if n and n.strip()))
    characters: list[dict[str, Any]] = []
    inventory_types: list[dict[str, Any]] = []

    for i in range(0, len(unique), 400):
        chunk = unique[i : i + 400]
        _, data, _ = _esi_request("/universe/ids/", method="POST", body=chunk)
        if isinstance(data, dict):
            characters.extend(data.get("characters") or [])
            inventory_types.extend(data.get("inventory_types") or [])

    if characters:
        db.upsert_character_ids(characters)
    if inventory_types:
        db.upsert_item_types([{"typeId": t["id"], "name": t["name"]} for t in inventory_types])

    return {"characters": characters, "inventoryTypes": inventory_types}


def resolve_session_entities(session_id: str) -> dict[str, int]:
    conn = db.get_db()
    chars = conn.execute(
        "SELECT DISTINCT character_name FROM loot_entries WHERE session_id = ? AND character_id IS NULL",
        (session_id,),
    ).fetchall()
    items = conn.execute(
        "SELECT DISTINCT item_name FROM loot_entries WHERE session_id = ? AND type_id IS NULL",
        (session_id,),
    ).fetchall()
    session_row = conn.execute(
        "SELECT compressed_items FROM fleet_sessions WHERE id = ?", (session_id,)
    ).fetchone()

    compressed_list: list[str] = []
    if session_row and session_row["compressed_items"]:
        try:
            parsed = json.loads(session_row["compressed_items"])
            if isinstance(parsed, list):
                compressed_list = [str(x) for x in parsed]
        except json.JSONDecodeError:
            pass

    missing_comp: list[str] = []
    for raw_key in compressed_list:
        base_name = raw_key.split("||", 1)[1] if "||" in raw_key else raw_key
        comp_name = db.get_compressed_item_name(base_name)
        if not comp_name:
            continue
        exists = conn.execute(
            "SELECT type_id FROM item_types WHERE LOWER(name) = LOWER(?)", (comp_name,)
        ).fetchone()
        if not exists:
            missing_comp.append(comp_name)

    all_names = (
        [r["character_name"] for r in chars]
        + [r["item_name"] for r in items]
        + missing_comp
    )
    if not all_names:
        return {"charactersResolved": 0, "typesResolved": 0}

    res = resolve_names_via_esi(all_names)
    return {
        "charactersResolved": len(res["characters"]),
        "typesResolved": len(res["inventoryTypes"]),
    }


def sync_all_regions() -> int:
    _, data, _ = _esi_request("/universe/regions/")
    if not isinstance(data, list):
        return 0
    # Exclude wormhole (11xxxxxx) and abyssal/hidden regions (>= 12xxxxxx) without classic markets
    ids = [int(x) for x in data if 10000000 <= int(x) < 11000000]
    names_map = _resolve_universe_names(ids)
    rows = [{"regionId": rid, "name": name} for rid, name in names_map.items()]
    db.upsert_regions(rows)
    return len(rows)


def load_market_group_details(
    group_id: int, cancel: threading.Event | None = None
) -> dict[str, int]:
    status, data, _ = _esi_request(f"/markets/groups/{group_id}/", cancel=cancel)
    if status == 404 or not isinstance(data, dict):
        return {"loadedTypes": 0, "subgroups": 0}

    types = [int(x) for x in (data.get("types") or [])]
    db.upsert_market_groups(
        [
            {
                "marketGroupId": int(data["market_group_id"]),
                "parentGroupId": data.get("parent_group_id"),
                "name": str(data["name"]),
                "description": str(data.get("description") or ""),
                "hasTypes": len(types) > 0,
                "loaded": True,
            }
        ]
    )
    if types:
        names_map = _resolve_universe_names(types, cancel=cancel)
        db.upsert_item_types(
            [
                {"typeId": tid, "name": names_map[tid], "marketGroupId": int(data["market_group_id"])}
                for tid in types
                if tid in names_map
            ]
        )
    return {"loadedTypes": len(types), "subgroups": 0}


def sync_market_groups_tree_async(force: bool = False) -> None:
    with _state_lock:
        if _sync_status["running"]:
            raise RuntimeError("Es läuft bereits eine ESI-Synchronisation.")
        _abort_event.clear()
        _sync_status.update(
            {
                "running": True,
                "total": 0,
                "completed": 0,
                "skipped": 0,
                "failed": 0,
                "currentItem": "Lade Marktgruppen-Liste…",
                "lastError": None,
                "finishedAt": None,
            }
        )
    _emit({"type": "sync_progress", "status": get_sync_status()})

    def worker() -> None:
        try:
            _, data, _ = _esi_request("/markets/groups/", cancel=_abort_event)
            all_ids = [int(x) for x in data] if isinstance(data, list) else []
            loaded_set: set[int] = set()
            if not force:
                rows = db.get_db().execute(
                    "SELECT market_group_id FROM market_groups WHERE loaded = 1"
                ).fetchall()
                loaded_set = {int(r["market_group_id"]) for r in rows}
            pending = [gid for gid in all_ids if gid not in loaded_set]

            with _state_lock:
                _sync_status["total"] = len(all_ids)
                _sync_status["skipped"] = len(loaded_set)
                _sync_status["completed"] = len(loaded_set)
            _emit({"type": "sync_progress", "status": get_sync_status()})

            def load_one(gid: int) -> None:
                if _abort_event.is_set():
                    return
                try:
                    load_market_group_details(gid, cancel=_abort_event)
                    with _state_lock:
                        _sync_status["completed"] += 1
                        _sync_status["currentItem"] = f"Marktgruppe #{gid}"
                        comp = _sync_status["completed"]
                    if comp % 5 == 0:
                        _emit({"type": "sync_progress", "status": get_sync_status()})
                except Exception as exc:
                    if _abort_event.is_set():
                        return
                    msg = str(exc)
                    with _state_lock:
                        _sync_status["failed"] += 1
                        _sync_status["lastError"] = msg
                    if "Rate-Limit" in msg:
                        _abort_event.set()

            with ThreadPoolExecutor(max_workers=CONCURRENCY) as pool:
                futures = [pool.submit(load_one, gid) for gid in pending]
                for fut in as_completed(futures):
                    fut.result()

            st = get_sync_status()
            _emit(
                {
                    "type": "toast",
                    "level": "warn" if st["failed"] > 0 else "success",
                    "message": (
                        "Marktgruppen-Sync abgebrochen."
                        if _abort_event.is_set()
                        else f"Marktgruppen aktualisiert ({st['completed']}/{st['total']})."
                    ),
                }
            )
        except Exception as exc:
            with _state_lock:
                _sync_status["lastError"] = str(exc)
            _emit({"type": "toast", "level": "error", "message": str(exc)})
        finally:
            with _state_lock:
                _sync_status["running"] = False
                _sync_status["currentItem"] = ""
                _sync_status["finishedAt"] = db.now_iso()
            _emit({"type": "sync_progress", "status": get_sync_status()})

    threading.Thread(target=worker, daemon=True, name="esi-groups-sync").start()


def search_items_via_esi_fallback(query: str) -> list[dict[str, Any]]:
    trimmed = query.strip()
    if not trimmed:
        return []
    res = resolve_names_via_esi([trimmed])
    return [{"typeId": t["id"], "name": t["name"]} for t in res["inventoryTypes"]]


def _yesterday_utc() -> str:
    return (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%d")


def _parse_iso_ts(iso: str | None) -> float | None:
    if not iso:
        return None
    try:
        cleaned = iso[:-1] + "+00:00" if iso.endswith("Z") else iso
        return datetime.fromisoformat(cleaned).timestamp()
    except ValueError:
        return None


def _is_fresh_iso(iso: str | None, ttl_sec: float, now_ts: float | None = None) -> bool:
    parsed = _parse_iso_ts(iso)
    if parsed is None:
        return False
    ref = now_ts if now_ts is not None else datetime.now(timezone.utc).timestamp()
    return (ref - parsed) < ttl_sec


def _is_history_fresh(
    region_id: int, type_id: int, force_history: bool, yesterday: str
) -> bool:
    if force_history:
        return False
    fetched_at = db.get_sync_cache_timestamp(region_id, type_id, "history")
    if fetched_at:
        return _is_fresh_iso(fetched_at, MARKET_HISTORY_TTL_SEC)
    cov = db.get_history_coverage(region_id, type_id)
    return bool(cov["latestDate"] and cov["latestDate"] >= yesterday and cov["count"] >= 25)


def _is_orders_fresh(region_id: int, type_id: int) -> bool:
    fetched_at = db.get_sync_cache_timestamp(region_id, type_id, "orders")
    return _is_fresh_iso(fetched_at, MARKET_ORDERS_TTL_SEC)


def estimate_price_sync(
    region_id: int,
    type_ids: list[int],
    include_orders: bool,
    force_history: bool,
    include_history: bool = True,
) -> dict[str, Any]:
    unique_ids = list(dict.fromkeys(type_ids))
    yesterday = _yesterday_utc()
    history_only = include_history and not include_orders

    history_needed = 0
    order_needed = 0
    skipped_history = 0
    orders_within_rule = 0
    history_within_rule = 0
    skipped_cached = 0

    for tid in unique_ids:
        needs_history = False
        if include_history:
            history_fresh = _is_history_fresh(region_id, tid, False, yesterday)
            needs_history = history_only or force_history or not history_fresh
            if needs_history:
                history_needed += 1
                if history_fresh:
                    history_within_rule += 1
            else:
                skipped_history += 1

        if include_orders:
            orders_fresh = _is_orders_fresh(region_id, tid)
            order_needed += 1
            if orders_fresh:
                orders_within_rule += 1

        if not needs_history and not include_orders:
            skipped_cached += 1

    rule_warnings: list[str] = []
    if orders_within_rule > 0:
        noun = "Item wurde" if orders_within_rule == 1 else "Items wurden"
        rule_warnings.append(
            f"{orders_within_rule} {noun} bereits in den letzten 5 Min. für Market Orders abgerufen (Regel: alle 5 Min.)."
        )
    if history_within_rule > 0:
        noun = "Item wurde" if history_within_rule == 1 else "Items wurden"
        rule_warnings.append(
            f"{history_within_rule} {noun} bereits innerhalb von 24 Std. für Market History abgerufen (Regel: 1× täglich)."
        )

    total_req = history_needed + order_needed
    warning_level = "none"
    if include_orders and not include_history:
        mode_hint = "Nur Live-Orders · Regel: alle 5 Min."
    elif include_history and not include_orders:
        mode_hint = "Nur Market History · Regel: 1× täglich"
    else:
        mode_hint = "History: 1× täglich, Orders: alle 5 Min."

    message = (
        f"Hinweis: {' '.join(rule_warnings)}"
        if rule_warnings
        else f"{total_req} ESI-Anfragen geplant ({skipped_cached} aus Cache · {mode_hint})."
    )
    if total_req > 100:
        warning_level = "high"
        message = f"Hohe Anfrageanzahl: {total_req} ESI-Requests (Limit ca. 300/Min bzw. 100 Fehler/Min). Bitte bestätigen oder Untergruppe wählen."
    elif total_req > 25:
        warning_level = "warn"
        message = f"Mittlere Anfrageanzahl: {total_req} ESI-Requests. Der Abruf erfolgt gedrosselt und kann jederzeit abgebrochen werden."
    elif rule_warnings:
        warning_level = "warn"

    return {
        "totalItems": len(unique_ids),
        "historyRequestsNeeded": history_needed,
        "orderRequestsNeeded": order_needed,
        "skippedCached": skipped_cached,
        "skippedHistory": skipped_history,
        "skippedOrders": 0,
        "ordersWithinRule": orders_within_rule,
        "historyWithinRule": history_within_rule,
        "ruleWarnings": rule_warnings,
        "totalRequests": total_req,
        "warningLevel": warning_level,
        "message": message,
    }


def _resolve_system_security_batch(
    system_ids: list[int], cancel: threading.Event | None = None
) -> dict[int, float]:
    result: dict[int, float] = {}
    missing: list[int] = []
    for sid in dict.fromkeys(system_ids):
        cached = db.get_cached_system_security(sid)
        if cached is not None:
            result[sid] = cached
        else:
            missing.append(sid)

    if not missing:
        return result

    to_save: list[dict[str, Any]] = []
    save_lock = threading.Lock()

    def fetch_sys(sid: int) -> None:
        if cancel and cancel.is_set():
            return
        try:
            _, data, _ = _esi_request(f"/universe/systems/{sid}/", cancel=cancel)
            if isinstance(data, dict) and isinstance(data.get("security_status"), (int, float)):
                sec = float(data["security_status"])
                with save_lock:
                    result[sid] = sec
                    to_save.append({"systemId": sid, "securityStatus": sec})
        except Exception:
            pass

    with ThreadPoolExecutor(max_workers=min(CONCURRENCY, len(missing))) as pool:
        list(pool.map(fetch_sys, missing))
    if to_save:
        db.upsert_system_security(to_save)
    return result


def _fetch_item_history_30d(
    region_id: int, type_id: int, cancel: threading.Event | None = None
) -> int:
    status, data, _ = _esi_request(
        f"/markets/{region_id}/history/?type_id={type_id}", cancel=cancel
    )
    if status == 404 or not isinstance(data, list):
        db.set_sync_cache_timestamp(region_id, type_id, "history")
        return 0
    cutoff_str = (datetime.now(timezone.utc) - timedelta(days=500)).strftime("%Y-%m-%d")
    rows = [
        {
            "date": str(r["date"]),
            "average": float(r.get("average", 0)),
            "highest": float(r.get("highest", 0)),
            "lowest": float(r.get("lowest", 0)),
            "volume": float(r.get("volume", 0)),
            "orderCount": int(r.get("order_count", 0)),
        }
        for r in data
        if isinstance(r, dict) and isinstance(r.get("date"), str) and r["date"] >= cutoff_str
    ]
    if rows:
        db.save_price_history(region_id, type_id, rows)
    else:
        db.set_sync_cache_timestamp(region_id, type_id, "history")
    return len(rows)


def _persist_fetched_orders(
    region_id: int,
    type_id: int,
    fetched_at: str,
    collected: list[dict[str, Any]],
    cancel: threading.Event | None = None,
) -> None:
    if not collected:
        db.set_sync_cache_timestamp(region_id, type_id, "orders", fetched_at)
        return

    valid_orders = [
        o
        for o in collected
        if isinstance(o, dict) and isinstance(o.get("price"), (int, float)) and float(o["price"]) > 0
    ]
    if not valid_orders:
        db.set_sync_cache_timestamp(region_id, type_id, "orders", fetched_at)
        return

    sys_ids = [
        int(o["system_id"])
        for o in valid_orders
        if o.get("system_id") is not None and int(o["system_id"]) > 0
    ]
    sec_map = _resolve_system_security_batch(sys_ids, cancel=cancel) if sys_ids else {}
    npc_ids = list(
        dict.fromkeys(
            int(o["location_id"])
            for o in valid_orders
            if o.get("location_id") is not None
            and 0 < int(o["location_id"]) < PLAYER_STRUCTURE_THRESHOLD
        )
    )
    if npc_ids:
        cached_stations = db.get_cached_station_names(npc_ids)
        missing_stations = [lid for lid in npc_ids if lid not in cached_stations]
        if missing_stations:
            try:
                names_map = _resolve_universe_names(missing_stations, cancel=cancel)
                db.upsert_station_names(
                    [{"locationId": lid, "name": name} for lid, name in names_map.items()]
                )
            except Exception:
                pass

    db.save_order_snapshot(
        region_id,
        type_id,
        fetched_at,
        [
            {
                "isBuy": bool(o.get("is_buy_order")),
                "price": float(o["price"]),
                "volumeRemain": int(o.get("volume_remain") or 0),
                "locationId": int(o.get("location_id") or 0),
                "systemId": int(o.get("system_id") or 0),
                "securityStatus": sec_map.get(int(o.get("system_id") or 0)),
                "isPlayerStructure": int(o.get("location_id") or 0) >= PLAYER_STRUCTURE_THRESHOLD,
            }
            for o in valid_orders
        ],
    )


def _fetch_item_live_orders(
    region_id: int, type_id: int, cancel: threading.Event | None = None
) -> int:
    fetched_at = db.now_iso()
    collected: list[dict[str, Any]] = []
    for page in range(1, 4):
        status, data, headers = _esi_request(
            f"/markets/{region_id}/orders/?order_type=all&type_id={type_id}&page={page}",
            cancel=cancel,
        )
        if status == 404 or not isinstance(data, list):
            break
        collected.extend(data)
        total_pages = int(headers.get("x-pages", "1"))
        if page >= total_pages:
            break

    _persist_fetched_orders(region_id, type_id, fetched_at, collected, cancel=cancel)
    return len(collected)


def run_price_sync_async(
    region_id: int,
    type_ids: list[int],
    include_orders: bool,
    force_history: bool,
    include_history: bool = True,
) -> None:
    unique_ids = list(dict.fromkeys(type_ids))
    if not unique_ids:
        return
    history_only = include_history and not include_orders

    with _state_lock:
        if _sync_status["running"]:
            raise RuntimeError("Es läuft bereits eine ESI-Synchronisation.")
        _abort_event.clear()
        _sync_status.update(
            {
                "running": True,
                "total": len(unique_ids),
                "completed": 0,
                "skipped": 0,
                "failed": 0,
                "currentItem": "Starte Abruf…",
                "lastError": None,
                "finishedAt": None,
            }
        )
    _emit({"type": "sync_progress", "status": get_sync_status()})

    rows = db.get_db().execute(
        f"SELECT type_id, name FROM item_types WHERE type_id IN ({','.join('?' for _ in unique_ids)})",
        unique_ids,
    ).fetchall()
    name_map = {int(r["type_id"]): str(r["name"]) for r in rows}
    yesterday = _yesterday_utc()

    def worker() -> None:
        orders_within_rule = 0
        history_within_rule = 0
        rule_lock = threading.Lock()
        try:
            def sync_one(tid: int) -> None:
                nonlocal orders_within_rule, history_within_rule
                if _abort_event.is_set():
                    return
                label = name_map.get(tid, f"Item #{tid}")
                with _state_lock:
                    _sync_status["currentItem"] = label
                try:
                    did_work = False
                    if include_history:
                        history_fresh = _is_history_fresh(region_id, tid, False, yesterday)
                        needs_history = history_only or force_history or not history_fresh
                        if needs_history:
                            if history_fresh:
                                with rule_lock:
                                    history_within_rule += 1
                            _fetch_item_history_30d(region_id, tid, cancel=_abort_event)
                            did_work = True
                    if include_orders:
                        if _is_orders_fresh(region_id, tid):
                            with rule_lock:
                                orders_within_rule += 1
                        _fetch_item_live_orders(region_id, tid, cancel=_abort_event)
                        did_work = True
                    with _state_lock:
                        if not did_work:
                            _sync_status["skipped"] += 1
                        _sync_status["completed"] += 1
                except Exception as exc:
                    if _abort_event.is_set():
                        return
                    msg = str(exc)
                    with _state_lock:
                        _sync_status["failed"] += 1
                        _sync_status["lastError"] = msg
                    if "Rate-Limit" in msg:
                        _abort_event.set()
                _emit({"type": "sync_progress", "status": get_sync_status()})

            with ThreadPoolExecutor(max_workers=min(CONCURRENCY, len(unique_ids))) as pool:
                futures = [pool.submit(sync_one, tid) for tid in unique_ids]
                for fut in as_completed(futures):
                    fut.result()

            st = get_sync_status()
            rule_hints: list[str] = []
            if orders_within_rule > 0:
                rule_hints.append(f"{orders_within_rule}× Orders < 5 Min.")
            if history_within_rule > 0:
                rule_hints.append(f"{history_within_rule}× History < 24 Std.")
            hint_suffix = f" · Regel-Hinweis: {', '.join(rule_hints)}" if rule_hints else ""
            if include_orders and not include_history:
                action_label = "Live-Orders aktualisiert"
            elif include_history and not include_orders:
                action_label = "Preishistorie aktualisiert"
            else:
                action_label = "Preise aktualisiert"
            cache_suffix = f", {st['skipped']} aus Cache" if st["skipped"] > 0 else ""
            _emit(
                {
                    "type": "toast",
                    "level": "warn" if (st["failed"] > 0 or rule_hints) else "success",
                    "message": (
                        "Preisabruf abgebrochen."
                        if _abort_event.is_set()
                        else f"{action_label} ({st['completed']}/{st['total']}{cache_suffix}){hint_suffix}."
                    ),
                }
            )
        except Exception as exc:
            with _state_lock:
                _sync_status["lastError"] = str(exc)
            _emit({"type": "toast", "level": "error", "message": str(exc)})
        finally:
            with _state_lock:
                _sync_status["running"] = False
                _sync_status["currentItem"] = ""
                _sync_status["finishedAt"] = db.now_iso()
            _emit({"type": "sync_progress", "status": get_sync_status()})
            _emit({"type": "sessions_changed"})

    threading.Thread(target=worker, daemon=True, name="esi-price-sync").start()


def resolve_order_stations(
    locations: list[dict[str, Any]],
) -> dict[str, int]:
    unique_map: dict[int, int | None] = {}
    for loc in locations:
        try:
            lid = int(loc.get("locationId") or 0)
        except (TypeError, ValueError):
            continue
        if lid <= 0:
            continue
        raw_sid = loc.get("systemId")
        try:
            sid = int(raw_sid) if raw_sid is not None else 0
        except (TypeError, ValueError):
            sid = 0
        sid_val: int | None = sid if sid > 0 else None
        if lid not in unique_map or (unique_map[lid] is None and sid_val is not None):
            unique_map[lid] = sid_val

    all_ids = list(unique_map.keys())
    if not all_ids:
        return {"npcResolved": 0, "systemsResolved": 0, "playerStructures": 0}

    cached = db.get_cached_station_names(all_ids)
    npc_to_resolve: list[int] = []
    player_entries: list[tuple[int, int | None]] = []

    for lid, sid in unique_map.items():
        if lid >= PLAYER_STRUCTURE_THRESHOLD:
            player_entries.append((lid, sid))
        elif lid not in cached:
            npc_to_resolve.append(lid)

    to_upsert: list[dict[str, Any]] = []
    npc_resolved = 0

    if npc_to_resolve:
        names = _resolve_universe_names(npc_to_resolve)
        for nid, name in names.items():
            to_upsert.append({"locationId": nid, "name": name})
            npc_resolved += 1

    systems_resolved = 0
    player_needing_label = [
        (lid, sid)
        for lid, sid in player_entries
        if not cached.get(lid) or str(cached.get(lid)).startswith("Player Structure #")
    ]
    if player_needing_label:
        sys_ids = list({sid for _, sid in player_needing_label if sid is not None and sid > 0})
        sys_names = _resolve_universe_names(sys_ids) if sys_ids else {}
        for lid, sid in player_needing_label:
            sys_name = sys_names.get(sid) if sid is not None else None
            if sys_name:
                to_upsert.append({"locationId": lid, "name": f"{sys_name} — Spielerstruktur #{lid}"})
                systems_resolved += 1

    if to_upsert:
        db.upsert_station_names(to_upsert)

    return {
        "npcResolved": npc_resolved,
        "systemsResolved": systems_resolved,
        "playerStructures": len(player_entries),
    }


def compare_item_across_regions(
    type_id: int,
    regions: list[dict[str, Any]],
    cached_quotes: dict[int, dict[str, Any]] | None,
    on_quote: Callable[[dict[str, Any], int, int, bool], None],
    cancel: threading.Event | None = None,
) -> dict[str, int]:
    total = len(regions)
    if total == 0:
        return {"fetched": 0, "ruleExceeded": 0}

    now_ts = datetime.now(timezone.utc).timestamp()
    progress_lock = threading.Lock()
    completed = 0
    fetched_count = 0
    rule_exceeded_count = 0

    def fetch_region(region: dict[str, Any]) -> None:
        nonlocal completed, fetched_count, rule_exceeded_count
        if cancel and cancel.is_set():
            return
        rid = int(region["regionId"])
        existing = cached_quotes.get(rid) if cached_quotes else None
        last_order_ts = (
            (existing.get("fetchedAt") if existing else None)
            or db.get_sync_cache_timestamp(rid, type_id, "orders")
        )
        rule_exceeded = _is_fresh_iso(last_order_ts, MARKET_ORDERS_TTL_SEC, now_ts)

        sell_min: float | None = None
        sell_volume = 0.0
        sell_count = 0
        buy_max: float | None = None
        buy_volume = 0.0
        buy_count = 0
        error: str | None = None
        fetched_at = db.now_iso()
        collected: list[dict[str, Any]] = []

        try:
            for page in range(1, 4):
                status, data, headers = _esi_request(
                    f"/markets/{rid}/orders/?order_type=all&type_id={type_id}&page={page}",
                    cancel=cancel,
                )
                if status == 404 or not isinstance(data, list):
                    break
                collected.extend(data)
                for raw in data:
                    if not isinstance(raw, dict):
                        continue
                    price = float(raw.get("price") or 0)
                    vol = float(raw.get("volume_remain") or 0)
                    if price <= 0:
                        continue
                    if raw.get("is_buy_order"):
                        buy_count += 1
                        buy_volume += vol
                        if buy_max is None or price > buy_max:
                            buy_max = price
                    else:
                        sell_count += 1
                        sell_volume += vol
                        if sell_min is None or price < sell_min:
                            sell_min = price
                total_pages = int(headers.get("x-pages", "1"))
                if page >= total_pages:
                    break

            if not (cancel and cancel.is_set()):
                _persist_fetched_orders(rid, type_id, fetched_at, collected, cancel=cancel)
        except Exception as exc:
            if cancel and cancel.is_set():
                return
            error = str(exc)

        if cancel and cancel.is_set():
            return

        quote: dict[str, Any] = {
            "regionId": rid,
            "regionName": region["name"],
            **({"hubName": region["hubName"]} if region.get("hubName") else {}),
            "isHub": bool(region.get("isHub")),
            "sellMin": sell_min,
            "sellVolume": sell_volume,
            "sellCount": sell_count,
            "buyMax": buy_max,
            "buyVolume": buy_volume,
            "buyCount": buy_count,
        }
        if error:
            quote["error"] = error
        else:
            quote["fetchedAt"] = fetched_at

        with progress_lock:
            completed += 1
            if not error:
                fetched_count += 1
            if rule_exceeded:
                rule_exceeded_count += 1
            comp_snap = completed

        on_quote(quote, comp_snap, total, rule_exceeded)

    with ThreadPoolExecutor(max_workers=min(6, total)) as pool:
        futures = [pool.submit(fetch_region, reg) for reg in regions]
        for fut in as_completed(futures):
            fut.result()

    return {"fetched": fetched_count, "ruleExceeded": rule_exceeded_count}

