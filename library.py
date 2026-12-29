"""Personal Lab data stored independently of the checkout."""

import json
import os
from pathlib import Path
import re
import sqlite3
import sys
from contextlib import closing, contextmanager


COLLECTION_TYPES = {
    "drinks": dict,
    "beans": dict,
    "beanSelections": str,
    "hiddenBeans": bool,
    "beanCounts": int,
    "cardAppearances": dict,
    "history": dict,
}
CUP_FIELDS = {"drink", "bean", "beanName", "beanPersonal", "name", "cn", "cardType", "recipe"}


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


def validate_entry(entry, *, server_history=False):
    if not isinstance(entry, dict):
        raise ValueError("Invalid library entry")
    collection, key, value = (entry.get(field) for field in ("collection", "key", "value"))
    if not isinstance(collection, str) or collection not in COLLECTION_TYPES:
        raise ValueError("Invalid library collection")
    if not isinstance(key, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,120}", key):
        raise ValueError("Invalid library key")
    if type(value) is not COLLECTION_TYPES[collection]:
        raise ValueError("Invalid library value")
    if collection == "history" and "confirmedRecipe" in value and not server_history:
        raise ValueError("Invalid history recipe snapshot")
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
    data["hiddenDrinks"] = dict.fromkeys((row[0] for row in connection.execute("SELECT key FROM hidden_drinks")), True)
    return data


@contextmanager
def open_library():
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
        connection.execute("CREATE TABLE IF NOT EXISTS hidden_drinks (key TEXT PRIMARY KEY NOT NULL)")
        yield connection


def access_library(payload=None):
    with open_library() as connection:
        if payload is not None:
            write_library(connection, payload)
        return library_state(connection)


def write_library(connection, payload):
    if not isinstance(payload, dict):
        raise ValueError("Invalid library request")
    if set(payload) == {"import"} and isinstance(payload["import"], list):
        entries = [validate_entry(entry) for entry in payload["import"]]
        connection.executemany(
            """INSERT OR IGNORE INTO entries SELECT ?1, ?2, ?3
               WHERE ?1 NOT IN ('drinks', 'beanSelections', 'cardAppearances')
                  OR NOT EXISTS (SELECT 1 FROM hidden_drinks WHERE key = ?2)""",
            entries,
        )
    elif set(payload) == {"save"}:
        entry = validate_entry(payload["save"])
        if entry[0] in {"drinks", "beanSelections", "cardAppearances"} and entry[1].startswith("custom-"):
            connection.execute("BEGIN IMMEDIATE")
            if connection.execute("SELECT 1 FROM hidden_drinks WHERE key = ?", (entry[1],)).fetchone():
                raise ValueError("Drink has been deleted")
        connection.execute(
            """INSERT INTO entries VALUES (?, ?, ?)
               ON CONFLICT(collection, key) DO UPDATE SET value = excluded.value""",
            entry,
        )
    elif set(payload) == {"deleteDrink"}:
        key = payload["deleteDrink"]
        if not isinstance(key, str) or not re.fullmatch(r"custom-[a-zA-Z0-9_-]{1,113}", key):
            raise ValueError("Invalid custom drink key")
        removed = connection.execute(
            """INSERT OR IGNORE INTO hidden_drinks (key)
               SELECT key FROM entries WHERE collection = 'drinks' AND key = ?""",
            (key,),
        )
        if not removed.rowcount and not connection.execute("SELECT 1 FROM hidden_drinks WHERE key = ?", (key,)).fetchone():
            raise ValueError("Unknown custom drink")
    else:
        raise ValueError("Invalid library request")


def record_brew(jid, item):
    """Commit the history entry, bean count and task identity together."""
    key = f"{item['at']:016d}-{jid}"
    history = validate_entry({"collection": "history", "key": key, "value": item}, server_history=True)
    count = validate_entry({"collection": "beanCounts", "key": item["bean"], "value": 0})
    with open_library() as connection:
        connection.execute("""CREATE TABLE IF NOT EXISTS recorded_brews (
            job_id TEXT PRIMARY KEY, history_key TEXT NOT NULL
        )""")
        inserted = connection.execute("INSERT OR IGNORE INTO recorded_brews VALUES (?, ?)", (jid, key))
        if inserted.rowcount:
            connection.execute("INSERT INTO entries VALUES (?, ?, ?)", history)
            previous = connection.execute(
                "SELECT value FROM entries WHERE collection = ? AND key = ?", count[:2]
            ).fetchone()
            total = json.loads(previous[0] if previous else count[2]) + 1
            connection.execute("REPLACE INTO entries VALUES (?, ?, ?)", (*count[:2], total))


def find_brew(jid):
    with open_library() as connection:
        row = connection.execute(
            """SELECT entries.value FROM recorded_brews JOIN entries ON entries.key = recorded_brews.history_key
               WHERE recorded_brews.job_id = ? AND entries.collection = 'history'""",
            (jid,),
        ).fetchone()
        return json.loads(row[0]) if row else None


def cup_directory():
    directory = (library_path().parent / "pending-brews").resolve()
    root = Path(__file__).resolve().parent
    if root == directory or root in directory.parents:
        raise ValueError("Personal data directory must be outside the checkout")
    return directory


def cup_file(jid):
    return cup_directory() / (jid + ".json")


def validate_cup(cup, drink):
    if (not isinstance(cup, dict) or cup.keys() != CUP_FIELDS or cup["drink"] != drink
            or any(not isinstance(cup[field], str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,120}", cup[field])
                   for field in ("drink", "bean", "cardType"))
            or any(not isinstance(cup[field], str) for field in ("beanName", "name", "cn"))
            or type(cup["beanPersonal"]) is not bool or not isinstance(cup["recipe"], dict)):
        raise ValueError("Invalid cup snapshot")
    json.dumps(cup, allow_nan=False)
    return cup


def stage_cup(jid, cup):
    path = cup_file(jid)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w", encoding="utf-8") as file:
        try:
            json.dump(cup, file, ensure_ascii=False, allow_nan=False)
            file.flush()
            os.fsync(file.fileno())
        except Exception:
            path.unlink(missing_ok=True)
            raise


def read_cup(jid):
    try:
        with cup_file(jid).open(encoding="utf-8") as file:
            return json.load(file)
    except FileNotFoundError:
        return None


def settle_cup(jid, status):
    state = status.get("state")
    if state not in {"done", "error", "aborted"}:
        return
    path = cup_file(jid)
    if state == "done":
        if (status.get("status"), status.get("device_ack_status")) != ("completed", "completed"):
            return
        cup = read_cup(jid)
        if cup is None:
            return
        at = status["at"]
        elapsed = status.get("elapsed")
        item = dict(cup, at=round(at * 1000), elapsed=elapsed)
        if elapsed is None:
            first = status["timeline"].get("firstWork")
            confirmed = status["timeline"].get("confirmed")
            if first is not None and 0 < first <= at and (confirmed is None or confirmed <= first):
                item["localElapsed"] = {"seconds": at - first, "basis": "first_work"}
            elif confirmed is not None and 0 < confirmed <= at:
                item["localElapsed"] = {"seconds": at - confirmed, "basis": "confirmation"}
        record_brew(jid, item)
    path.unlink(missing_ok=True)
