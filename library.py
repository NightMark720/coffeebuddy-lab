"""Personal Lab data stored independently of the checkout."""

import json
import os
from pathlib import Path
import re
import sqlite3
import sys
from contextlib import closing


COLLECTION_TYPES = {
    "drinks": dict,
    "beans": dict,
    "beanSelections": str,
    "hiddenBeans": bool,
    "beanCounts": int,
    "cardAppearances": dict,
    "history": dict,
}


def library_path():
    override = os.environ.get("COFFEEBUDDY_LAB_DATA_DIR")
    if override:
        directory = Path(override).expanduser()
    elif sys.platform == "darwin":
        directory = Path.home() / "Library" / "Application Support" / "CoffeeBuddy Lab"
    elif sys.platform == "win32":
        directory = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "CoffeeBuddy Lab"
    else:
        directory = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share") / "coffeebuddy-lab"
    return directory / "library.sqlite3"


def validate_entry(entry):
    if not isinstance(entry, dict):
        raise ValueError("Invalid library entry")
    collection, key, value = (entry.get(field) for field in ("collection", "key", "value"))
    if not isinstance(collection, str) or collection not in COLLECTION_TYPES:
        raise ValueError("Invalid library collection")
    if not isinstance(key, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,120}", key):
        raise ValueError("Invalid library key")
    if type(value) is not COLLECTION_TYPES[collection]:
        raise ValueError("Invalid library value")
    return collection, key, json.dumps(value, ensure_ascii=False, allow_nan=False)


def library_state(connection):
    data = {collection: {} for collection in COLLECTION_TYPES}
    rows = connection.execute(
        """SELECT collection, key, value FROM entries WHERE collection != 'history'
           UNION ALL
           SELECT collection, key, value FROM (
               SELECT collection, key, value FROM entries WHERE collection = 'history'
               ORDER BY key DESC LIMIT 20
           )"""
    )
    for collection, key, value in rows:
        data[collection][key] = json.loads(value)
    return data


def access_library(payload=None):
    path = library_path().resolve()
    if Path(__file__).resolve().parent in path.parents:
        raise ValueError("Personal data directory must be outside the checkout")
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with closing(sqlite3.connect(path)) as connection, connection:
        connection.execute(
            """CREATE TABLE IF NOT EXISTS entries (
                collection TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL,
                PRIMARY KEY (collection, key)
            )"""
        )
        if payload is not None:
            write_library(connection, payload)
        return library_state(connection)


def write_library(connection, payload):
    if not isinstance(payload, dict):
        raise ValueError("Invalid library request")
    if set(payload) == {"import"} and isinstance(payload["import"], list):
        entries = [validate_entry(entry) for entry in payload["import"]]
        connection.executemany("INSERT OR IGNORE INTO entries VALUES (?, ?, ?)", entries)
    elif set(payload) == {"save"}:
        entry = validate_entry(payload["save"])
        connection.execute(
            """INSERT INTO entries VALUES (?, ?, ?)
               ON CONFLICT(collection, key) DO UPDATE SET value = excluded.value""",
            entry,
        )
    elif set(payload) == {"brew", "beanCount"}:
        entry = validate_entry(payload["brew"])
        count = validate_entry(payload["beanCount"])
        if entry[0] != "history" or count[0] != "beanCounts":
            raise ValueError("Invalid brew record")
        inserted = connection.execute("INSERT OR IGNORE INTO entries VALUES (?, ?, ?)", entry)
        if inserted.rowcount:
            previous = connection.execute(
                "SELECT value FROM entries WHERE collection = ? AND key = ?", count[:2]
            ).fetchone()
            total = json.loads(previous[0] if previous else count[2]) + 1
            connection.execute("REPLACE INTO entries VALUES (?, ?, ?)", (*count[:2], total))
    else:
        raise ValueError("Invalid library request")
