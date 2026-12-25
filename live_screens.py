"""Read the same user's local Live Core health snapshot, never the USB ports."""
import json
from pathlib import Path
import socket
import time

ROLES = ("grammy", "kelvin", "baro")
CONNECTED = ("solo", "standby", "active", "alarm", "stale")
HEALTH = Path.home() / "Library/Application Support/CoffeeBuddyLiveCore/health.sock"


def screen_status():
    unavailable = {"available": False, "online": dict.fromkeys(ROLES, False)}
    if not hasattr(socket, "AF_UNIX"):
        return unavailable
    try:
        raw = bytearray()
        deadline = time.monotonic() + 0.5
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
            client.settimeout(0.5)
            client.connect(str(HEALTH))
            while len(raw) <= 4096:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    return unavailable
                client.settimeout(remaining)
                chunk = client.recv(4097 - len(raw))
                if not chunk:
                    break
                raw.extend(chunk)
        if len(raw) > 4096:
            return unavailable
        boards = json.loads(raw.decode("utf-8"))["boards"]
        if not isinstance(boards, dict):
            return unavailable
        now = time.monotonic()
        online = dict.fromkeys(ROLES, False)
        for role in ROLES:
            item = boards.get(role)
            if isinstance(item, list) and len(item) == 3:
                mode, frame, updated = item
                online[role] = (mode in CONNECTED and type(frame) is int and frame >= 0
                                and type(updated) in (int, float) and now - 2 < updated <= now)
        return {"available": True, "online": online}
    except (OSError, ValueError, KeyError, TypeError, OverflowError, RecursionError):
        return unavailable
