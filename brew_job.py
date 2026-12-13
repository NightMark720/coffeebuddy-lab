"""Local queue handoff only. This module never sends a machine command."""
import argparse
import json
import time

import server

TERMINAL = {"done", "error", "aborted"}
NEXT = {
    "claimed": {"preparing"},
    "preparing": {"prepared"},
    "prepared": {"starting"},
    "starting": {"submitted", "uncertain"},
    "submitted": {"preheating", "brewing", "uncertain", "done"},
    "preheating": {"brewing", "uncertain", "done"},
    "brewing": {"cleaning", "awaiting_completion", "uncertain", "done"},
    "cleaning": {"awaiting_completion", "uncertain", "done"},
    "awaiting_completion": {"uncertain", "done"},
    "uncertain": {"submitted", "preheating", "brewing", "done"},
}


def claim(jid=None):
    with server.queue_lock():
        jobs = server.read_queue()
        job = next((j for j in jobs if j["phase"] == "pending"
                    and (jid is None or jid == j["id"])), None)
        if not job:
            return None
        statuses = server.read_status()
        now = round(time.time(), 3)
        old = statuses.get(job["id"], {})
        timeline = old.get("timeline", {"queued": job["ts"]})
        timeline["claimed"] = now
        statuses[job["id"]] = {"state": "claimed", "timeline": timeline, "at": now}
        job["phase"] = "claimed"
        server.write_queue(jobs)
        server.write_status(statuses)
        return job


def report(jid, state, receipt):
    if not isinstance(receipt, dict):
        raise ValueError("Expected a JSON object")
    with server.queue_lock():
        statuses = server.read_status()
        prev = statuses[jid]
        prior = prev["state"]
        heartbeat = state == prior and state in {"submitted", "preheating", "brewing", "cleaning", "awaiting_completion", "uncertain"}
        if prior not in NEXT or not (heartbeat or state in NEXT[prior] or state in {"error", "aborted"}):
            raise ValueError("Invalid job transition")
        if state == "done" and (receipt.get("status"), receipt.get("device_ack_status")) != ("completed", "completed"):
            raise ValueError("Missing machine completion acknowledgement")
        now = round(time.time(), 3)
        timeline = prev["timeline"]
        timeline.setdefault(state, now)
        if "firstPollSent" in receipt and "firstPollReceived" in receipt:
            timeline.setdefault("firstPollSent", receipt["firstPollSent"])
            timeline.setdefault("firstPollReceived", receipt["firstPollReceived"])
            timeline.setdefault("firstPollResult", receipt.get("action") or receipt.get("firstPollPhase") or state)
        if state == "starting" and isinstance(receipt.get("checked"), (int, float)):
            timeline["checked"] = receipt["checked"]
        if state in {"starting", "submitted"} and type(receipt.get("httpReused")) is bool:
            step = "recheck" if state == "starting" else "start"
            timeline.setdefault("httpReuse", {})[step] = receipt["httpReused"]
        if state == "brewing":
            timeline.setdefault("firstWork", now)
            if receipt.get("action"):
                timeline.setdefault("actions", {}).setdefault(receipt["action"], now)
                if receipt.get("source") in {"device", "command"}:
                    timeline.setdefault("actionSources", {}).setdefault(receipt["action"], receipt["source"])
        fields = ("action", "step", "detail", "temp", "tempSource", "progress", "progressSource",
                  "elapsed", "status", "device_ack_status")
        result = {k: receipt[k] for k in fields if k in receipt}
        result.update(state=state, at=now, timeline=timeline)
        if state in TERMINAL:
            jobs = server.read_queue()
            job = next(j for j in jobs if j["id"] == jid)
            job["phase"] = "done"
        statuses[jid] = result
        server.write_status(statuses)
        if state in TERMINAL:
            server.write_queue(jobs)
        return result


def timings(jid):
    """Return observed latencies in ms, without device or recipe details."""
    timeline = server.read_status()[jid].get("timeline", {})
    for action in ("grind_beans", "steaming", "make_milk_foam"):
        if action in timeline.get("actions", {}):
            timeline[action] = timeline["actions"][action]
    direct = "requested" in timeline
    segments = {
        "enqueue": ("confirmed", "queued"),
        "queueWait": ("queued", "claimed"),
        "preflight": ("requested" if direct else "claimed", "preparing"),
        "recipe": ("preparing", "prepared"),
        "confirmation": ("prepared", "confirmed" if direct else "starting"),
        "submit": ("starting", "submitted"),
        "untilWork": ("submitted", "firstWork"),
        "observedPreheat": ("preheating", "firstWork"),
        "totalToWork": ("confirmed", "firstWork"),
    }
    if direct:
        segments.update({
            "connectionWait": ("requested", "connected"),
            "deviceChecks": ("connected", "preparing"),
            "deviceList": ("connected", "listed"),
            "deviceContext": ("listed", "preparing"),
            "confirmToRecheck": ("confirmed", "checked"),
            "preview": ("requested", "prepared"),
            "confirmToStart": ("confirmed", "starting"),
            "firstPollWait": ("submitted", "firstPollSent"),
            "firstPollRequest": ("firstPollSent", "firstPollReceived"),
            "confirmToGrind": ("confirmed", "grind_beans"),
            "confirmToSteam": ("confirmed", "steaming"),
            "confirmToFoam": ("confirmed", "make_milk_foam"),
            "completionWait": ("awaiting_completion", "done"),
        })
    return {name: round(1000 * (timeline[end] - timeline[start]))
            for name, (start, end) in segments.items() if start in timeline and end in timeline}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    take = commands.add_parser("claim")
    take.add_argument("id", nargs="?")
    commands.add_parser("timings").add_argument("id")
    update = commands.add_parser("report")
    update.add_argument("id")
    update.add_argument("state", choices=sorted((NEXT.keys() | TERMINAL) - {"claimed"}))
    update.add_argument("receipt", nargs="?", type=json.loads, default={})
    args = parser.parse_args()
    if args.command == "claim":
        print(json.dumps(claim(args.id), ensure_ascii=False))
    elif args.command == "timings":
        print(json.dumps(timings(args.id)))
    else:
        report(args.id, args.state, args.receipt)
