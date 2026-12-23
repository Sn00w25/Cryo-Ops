"""Flexible EVE Online Loot History export parser (Python stdlib only)."""

from __future__ import annotations

import hashlib
import re
from datetime import datetime, timezone


def _parse_number_flexible(raw: str) -> float | None:
    cleaned = re.sub(r"\s+", "", raw.strip())
    if not cleaned:
        return None
    # German thousands separator (e.g. 1.024 or 1.182.732,5)
    if re.match(r"^\d{1,3}(\.\d{3})+(,\d+)?$", cleaned):
        try:
            return float(cleaned.replace(".", "").replace(",", "."))
        except ValueError:
            return None
    # English thousands separator (e.g. 1,024 or 1,182,732.5)
    if re.match(r"^\d{1,3}(,\d{3})+(\.\d+)?$", cleaned):
        try:
            return float(cleaned.replace(",", ""))
        except ValueError:
            return None
    try:
        return float(cleaned.replace(",", "."))
    except ValueError:
        return None


def _normalize_header(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.strip().lower())


def _split_row(line: str) -> list[str]:
    if "\t" in line:
        return [c.strip() for c in line.split("\t")]
    if ";" in line:
        return [c.strip() for c in line.split(";")]
    return [c.strip() for c in re.split(r"\s{2,}", line)]


def parse_eve_loot_log(content: str) -> list[dict]:
    stripped = content.lstrip("\ufeff")
    lines = [line.rstrip() for line in re.split(r"\r?\n", stripped) if line.strip()]
    if not lines:
        return []

    time_idx = 0
    char_idx = 1
    item_idx = 2
    qty_idx = 3
    group_idx = 4
    start_row = 0

    first_cols = [_normalize_header(c) for c in _split_row(lines[0])]
    header_keywords = (
        "time",
        "zeit",
        "character",
        "pilot",
        "member",
        "item",
        "quantity",
        "menge",
    )
    looks_like_header = any(any(k in h for k in header_keywords) for h in first_cols)

    if looks_like_header:
        start_row = 1
        time_idx = char_idx = item_idx = qty_idx = group_idx = -1
        for i, h in enumerate(first_cols):
            if time_idx == -1 and ("time" in h or "zeit" in h or h == "date"):
                time_idx = i
            elif char_idx == -1 and (
                "character" in h or "pilot" in h or "member" in h or "spieler" in h
            ):
                char_idx = i
            elif item_idx == -1 and h in (
                "itemtype",
                "item",
                "itemname",
                "type",
                "erz",
            ):
                item_idx = i
            elif qty_idx == -1 and (
                "quantity" in h or "qty" in h or "amount" in h or "menge" in h
            ):
                qty_idx = i
            elif group_idx == -1 and ("group" in h or "gruppe" in h):
                group_idx = i

    parsed: list[dict] = []
    for i in range(start_row, len(lines)):
        cols = _split_row(lines[i])
        if len(cols) < 3:
            continue

        timestamp = cols[time_idx] if 0 <= time_idx < len(cols) else ""
        character_name = cols[char_idx] if 0 <= char_idx < len(cols) else ""
        item_name = cols[item_idx] if 0 <= item_idx < len(cols) else ""
        raw_qty = cols[qty_idx] if 0 <= qty_idx < len(cols) else ""
        item_group = cols[group_idx] if 0 <= group_idx < len(cols) else ""

        if not looks_like_header and len(cols) >= 4:
            q2 = _parse_number_flexible(cols[2])
            q3 = _parse_number_flexible(cols[3])
            if q2 is not None and q3 is None:
                timestamp = cols[0]
                item_name = cols[1]
                raw_qty = cols[2]
                character_name = cols[3]

        quantity = _parse_number_flexible(raw_qty)
        if not character_name or not item_name or quantity is None or quantity <= 0:
            continue

        normalized_ts = (
            timestamp
            or datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
        )
        raw_key = f"{normalized_ts}|{character_name}|{item_name}|{quantity}|{i}"
        entry_id = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()[:24]

        parsed.append(
            {
                "id": entry_id,
                "timestamp": normalized_ts,
                "characterName": character_name,
                "itemName": item_name,
                "itemGroup": item_group,
                "quantity": quantity,
            }
        )

    return parsed
