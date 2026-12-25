"""One displayed proposal, one explicit confirmation, at most one start."""
from datetime import datetime
import json
import math
import os
import secrets
import sqlite3
import threading
import time
import uuid

import brew_job
import live_status
import server
from coffee_mcp import CoffeeError
from connection import Connection
from library import cup_file, library_path, settle_cup, stage_cup, validate_cup
from recipe_targets import confirmed_recipe


# The loopback UI selects this fixed recipe explicitly. Its names are display text.
LUNGO_RECIPE = {
    "recipe_name": "CoffeeLab Lungo",
    "description": "CoffeeBuddy Lab 仪表盘配方",
    "steps": [
        {"step": 1, "action": "grind_beans", "params": {"grams": 12, "grind_level": 5}},
        {"step": 2, "action": "brew_espresso", "target_coffee_yield_ml": 56, "params": {"stages": [
            {"temperature": 92, "pressure": 4, "volume_ml": 10, "rest_seconds": 6, "timeout_seconds": 26},
            {"temperature": 92, "pressure": 7, "volume_ml": 45},
            {"temperature": 92, "pressure": 4, "volume_ml": 25},
        ]}},
        {"step": 3, "action": "eject_grounds", "params": {}},
    ],
}


def reported_params_match(reported, expected):
    # The proposal can omit a target. Every target it does report must agree.
    return reported is None or (
        isinstance(reported, dict) and all(reported.get(key) in (None, value) for key, value in expected.items()))


def confirmed_lungo(proposal):
    """Require the brew actions and reject contradictions in the returned plan."""
    steps = proposal.get("execution_steps")
    if not isinstance(steps, list) or not steps:
        return False
    expected = LUNGO_RECIPE["steps"]
    if [live_status.obj(s).get("action") for s in steps] != [s["action"] for s in expected]:
        raise CoffeeError("prepare_failed")
    if any("step" in s for s in steps) and any(
            type(s.get("step")) is not int or s["step"] != i for i, s in enumerate(steps, 1)):
        raise CoffeeError("prepare_failed")
    grind, espresso, _ = steps
    target = expected[1]["target_coffee_yield_ml"]
    if (not reported_params_match(grind.get("params"), expected[0]["params"])
            or not reported_params_match(espresso, {"target_coffee_yield_ml": target})
            or not reported_params_match(espresso.get("params"), {"target_coffee_yield_ml": target})):
        raise CoffeeError("prepare_failed")
    stages = live_status.obj(espresso.get("params")).get("stages")
    expected_stages = expected[1]["params"]["stages"]
    if stages is not None and (
            not isinstance(stages, list) or len(stages) != len(expected_stages)
            or any(not isinstance(stage, dict) or not reported_params_match(stage, {"rest_seconds": 0, **preset})
                   for stage, preset in zip(stages, expected_stages))):
        raise CoffeeError("prepare_failed")
    return True


def now():
    return round(time.time(), 3)


def _report(jid, state, receipt, *, command=None, context=None, held=False):
    result = brew_job.report(jid, state, receipt)
    if not held:
        live_status.mirror.report(jid, result, command=command, context=context)
    if state in brew_job.TERMINAL:
        try:
            settle_cup(jid, result)
        except (OSError, sqlite3.Error, ValueError, KeyError, TypeError):
            pass  # Keep the durable receipt and staged cup for a later library access.


# The Lab runs one cup at a time. Keep one sample and one set of counters in memory.
_temperature_lock = threading.Lock()
_temperature_sample = None
_temperature_diagnostics = None


def temperature_for(jid):
    with _temperature_lock:
        if _temperature_sample and _temperature_sample[0] == jid:
            return dict(_temperature_sample[1])


def temperature_diagnostics_for(jid):
    with _temperature_lock:
        if _temperature_diagnostics and _temperature_diagnostics[0] == jid:
            return {source: {"last": data["last"], "counts": dict(data["counts"]),
                             "valuePresent": data["valuePresent"], "valueFinite": data["valueFinite"]}
                    for source, data in _temperature_diagnostics[1].items()}


def finite_number(value):
    try:
        return type(value) in (int, float) and math.isfinite(value)
    except OverflowError:
        return False


def _record_temperature(jid, source, reason, value):
    # Called under _temperature_lock. Keys are fixed literals from the sampling path.
    global _temperature_diagnostics
    if not _temperature_diagnostics or _temperature_diagnostics[0] != jid:
        _temperature_diagnostics = (jid, {})
    data = _temperature_diagnostics[1].setdefault(source, {"counts": {}, "valuePresent": 0, "valueFinite": 0})
    data["valuePresent"] += value is not None
    data["valueFinite"] += finite_number(value)
    data["last"] = reason
    data["counts"][reason] = data["counts"].get(reason, 0) + 1


@live_status.passive
def diagnose_temperature(jid, source, reason, value=None):
    with _temperature_lock:
        _record_temperature(jid, source, reason, value)


@live_status.passive
def observe_temperature(jid, value, source, reported_at, raw):
    global _temperature_sample
    stamp = live_status.timestamp(reported_at)
    received = now()
    reason = None
    if raw.get("error_code"):
        reason = "upstream_error"
    elif value is None:
        reason = "missing_value"
    elif not finite_number(value):
        reason = "invalid_value"
    elif reported_at is None:
        reason = "missing_timestamp"
    elif stamp is None:
        reason = "invalid_timestamp"
    elif raw.get("state_available") is False or raw.get("freshness") == "stale":
        reason = "stale_snapshot"
    elif stamp > received:
        reason = "future_timestamp"
    elif received - stamp >= live_status.MAX_AGE:
        reason = "expired_timestamp"
    elif live_status.freshness(raw, stamp, received) is not True:
        reason = "untrusted_snapshot"

    with _temperature_lock:
        if reason is None and _temperature_sample and _temperature_sample[0] == jid:
            previous = _temperature_sample[1]["reported_at"]
            if stamp == previous:
                reason = "duplicate_timestamp"
            elif stamp < previous:
                reason = "older_timestamp"
        if reason is None:
            _temperature_sample = (jid, {"value": value, "source": source, "reported_at": stamp})
        _record_temperature(jid, source, reason or "accepted", value)


def check_device(client, device):
    context = client.call("get_device_context", device_id=device)
    live_status.mirror.context(context, device)
    state = context.get("state") or {}
    if not (state.get("online") and state.get("state") == "idle" and not state.get("current_task")
            and context.get("ready") and not context.get("blockers")):
        raise CoffeeError("not_ready")


def idle_queue():
    jobs = server.read_queue()
    if any(j["phase"] in ("pending", "claimed") for j in jobs):
        raise CoffeeError("busy")
    return jobs


def expiry(value, prepared):
    if isinstance(value, str):
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            raise CoffeeError("expired")
        value = parsed.timestamp()
    if not finite_number(value):
        raise CoffeeError("expired")
    cap = prepared + 90
    if cap - prepared > 90:
        cap = math.nextafter(cap, -math.inf)
    return min(value - 2, cap)


def preview_expired(preview):
    return time.time() >= preview["until"] or time.monotonic() >= preview["deadline"]


class LiveBrew:
    def __init__(self):
        self.lock = threading.Lock()
        self.setup_lock = threading.Lock()
        self.connection = None
        self.preview = None
        self.connection_lock = threading.Lock()
        self.standby = None

    def settings(self):
        if self.connection is None:
            self.connection = Connection()
        return self.connection

    def client(self):
        return self.settings().client()

    def configure(self, action, body, redirect):
        # A preview owns its connection until cancellation, expiry or confirmation.
        with self.setup_lock, self.connection_lock:
            if action != "status":
                with self.lock, server.queue_lock():
                    idle_queue()
                    if self.preview:
                        raise CoffeeError("busy")
                if self.standby and action != "devices":
                    client, timer = self.standby
                    self.standby = None
                    timer.cancel()
                    client.close()
            settings = self.settings()
            if action == "devices" and settings.mode == "direct":
                settings.check(body)
                # The sign-in screen already opened a complete MCP session.
                # Keep that transport, but never reuse the returned device data.
                client, _, _, devices = self.list_devices()
                self.park(client)
                return settings.device_list(devices)
            return settings.run(action, body, redirect)

    def warmup(self):
        # The recipe view can establish transport, never prepare or start a drink.
        with self.connection_lock:
            with self.lock, server.queue_lock():
                if self.preview or self.standby:
                    return
                idle_queue()
            self.park(self.client())

    def park(self, client):
        # Caller holds connection_lock and has taken any previous standby.
        timer = threading.Timer(90, lambda: self.expire_connection(client, timer))
        timer.daemon = True
        self.standby = (client, timer)
        timer.start()

    def expire_connection(self, client, timer=None):
        with self.connection_lock:
            # A refresh may have parked the same client under a newer timer.
            if (self.standby and self.standby[0] is client
                    and (timer is None or self.standby[1] is timer)):
                self.standby = None
                client.close()

    def list_devices(self):
        """Take ownership under connection_lock. Revalidate devices on every use."""
        reused = bool(self.standby)
        if reused:
            client, timer = self.standby
            self.standby = None
            timer.cancel()
        else:
            client = self.client()
        try:
            connected = now()
            devices = client.call("list_devices")["devices"]
            return client, reused, connected, devices
        except Exception as error:
            client.close()
            if (not reused or not isinstance(error, (CoffeeError, OSError))
                    or isinstance(error, CoffeeError) and (error.retry_after or error.code != "connection")):
                raise
            # At most one fresh connection, only for this read.
            return self.list_devices()

    def prepare(self, body):
        with self.setup_lock:
            if "version" in body:
                self.settings().check(body)
            return self._prepare(body)

    def _prepare(self, body):
        requested = now()
        device = body.get("deviceId")
        key = body.get("recipeKey")
        recipe = body.get("recipe")
        built_in_lungo = body.get("builtInRecipe") == "lungo"
        if "cup" not in body and {"name", "cn"} <= body.keys():
            raise CoffeeError("panel_outdated")
        cup = validate_cup(body["cup"], body.get("drinkKey")) if "cup" in body else None
        if built_in_lungo:
            if body.get("drinkKey") != "lungo" or key is not None or recipe != LUNGO_RECIPE:
                raise CoffeeError("recipe")
            recipe = LUNGO_RECIPE
        if not device or not (isinstance(key, str) and key or isinstance(recipe, dict)):
            raise CoffeeError("recipe")
        with server.queue_lock():
            idle_queue()
        with self.connection_lock:
            client, reused, connected, devices = self.list_devices()
        try:
            listed = now()
            timeline = {"requested": requested, "connected": connected, "listed": listed,
                        "transport": getattr(client, "transport", "unknown"), "standbyReused": reused}
            if hasattr(client, "http_reused"):
                timeline["httpReuse"] = {"list": client.http_reused}
            if device == "auto":
                if not devices:
                    raise CoffeeError("no_device")
                device = os.environ.get("COFFEEBUDDY_DEVICE_ID", "").strip()
                if not device:
                    if len(devices) != 1:
                        raise CoffeeError("select_device")
                    device = devices[0]["device_id"]
                # Bind the preview and subsequent confirmation to the same real device.
                body = {**body, "deviceId": device}
            target = next((d for d in devices if d["device_id"] == device), None)
            if not target or target.get("online") is False:
                raise CoffeeError("not_ready")
            check_device(client, device)
            if "httpReuse" in timeline:
                timeline["httpReuse"]["check"] = client.http_reused
            preparing = now()
            proposal = client.call("prepare_brew", device_id=device, idempotency_key=str(uuid.uuid4()),
                                   **({"recipe_key": key} if key else {"recipe": recipe}))
            if (proposal.get("device_id") != device or not proposal.get("proposal_id")
                    or not proposal.get("summary") or (key and proposal.get("recipe_key") != key)):
                raise CoffeeError("recipe")
            prepared_at = time.monotonic()
            prepared_wall = time.time()
            prepared = round(prepared_wall, 3)
            recipe_targets = live_status.targets(proposal)
            drink_type = key if key != "lungo" else None
            if (built_in_lungo and confirmed_lungo(proposal)
                    and live_status.obj(recipe_targets).get("method") == "espresso"):
                drink_type = "lungo"
            timeline.update(preparing=preparing, prepared=prepared)
            if "httpReuse" in timeline:
                timeline["httpReuse"]["prepare"] = client.http_reused
            action_order = confirmed_order(proposal)
            plan = confirmed_recipe(proposal, menu=bool(key), milk_order=action_order) if cup is not None else None
            until = expiry(proposal.get("expires_at"), prepared_wall)
            deadline = prepared_at + (until - prepared_wall)
            if time.monotonic() >= deadline:
                raise CoffeeError("expired")
            token = secrets.token_urlsafe(32)
            timer = threading.Timer(max(0, deadline - time.monotonic()), self.cancel, args=(token,))
            timer.daemon = True
            with self.lock:
                if self.preview:
                    self.discard()
                self.preview = dict(client=client, token=token, timer=timer, until=until, deadline=deadline,
                                    body=body, cup=cup, confirmed_recipe=plan,
                                    proposal=proposal["proposal_id"], timeline=timeline,
                                    drink_type=drink_type, recipe_targets=recipe_targets,
                                    action_order=action_order)
                timer.start()
            result = dict(token=token, expiresAt=until, machine=target.get("nickname") or device,
                          summary=proposal["summary"])
            if cup is not None:
                result.update(cupVersion=2, confirmedRecipe=plan)
            return result
        except Exception:
            client.close()
            raise

    def discard(self):
        preview, self.preview = self.preview, None
        preview["timer"].cancel()
        preview["client"].close()

    def cancel(self, token):
        with self.lock:
            if self.preview and self.preview["token"] == token:
                self.discard()

    def confirm(self, data):
        if data.get("cupPlaced") is not True or data.get("start") is not True:
            raise CoffeeError("confirmation")
        jid = str(uuid.UUID(data["id"]))
        with self.lock, server.queue_lock():
            jobs = server.read_queue()
            if any(j["id"] == jid and j.get("source") == "lab-confirm" for j in jobs):
                return {"id": jid}
            preview = self.preview
            if not preview or data.get("token") != preview["token"] or preview_expired(preview):
                raise CoffeeError("expired")
            if any(j["id"] == jid or j["phase"] in ("pending", "claimed") for j in jobs):
                raise CoffeeError("busy")
            if preview["cup"] is not None:
                stage_cup(jid, dict(preview["cup"], confirmedRecipe=preview["confirmed_recipe"]))
            body = preview["body"]
            stamp = now()
            confirmed = data.get("confirmedAt")
            timeline = preview["timeline"]
            if not isinstance(confirmed, (int, float)) or not timeline["prepared"] <= confirmed <= stamp:
                confirmed = stamp
            timeline.update(confirmed=confirmed, queued=stamp, claimed=stamp)
            jobs.append(dict(id=jid, source="lab-confirm", phase="claimed", ts=stamp,
                             deviceId=body["deviceId"], recipeKey=body.get("recipeKey"),
                             drinkKey=body.get("drinkKey"), cup=preview["cup"] is not None))
            statuses = server.read_status()
            statuses[jid] = dict(state="prepared", timeline=timeline, at=stamp, direct=True)
            try:
                server.write_status(statuses)
                server.write_queue(jobs)
            except OSError:
                try:
                    if preview["cup"] is not None:
                        cup_file(jid).unlink(missing_ok=True)
                finally:
                    self.discard()
                raise
            self.preview = None
            preview["timer"].cancel()
            live_status.mirror.begin(jid, preview["drink_type"], preview["recipe_targets"])
        threading.Thread(target=execute, args=(jid, preview), daemon=True).start()
        return {"id": jid}


def save_key(jid, device, key):
    directory = library_path().parent / "brew-requests"
    if any(str(p) == server.ROOT for p in directory.resolve().parents):
        raise CoffeeError("storage")
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = directory / (jid + ".json")
    with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as f:
        json.dump({"device_id": device, "idempotency_key": key}, f)
        f.flush()
        os.fsync(f.fileno())
    return path


def execute(jid, preview):
    client = preview["client"]
    device = preview["body"]["deviceId"]
    started = False
    try:
        with_milk = has_milk(preview["body"])
        check_device(client, device)
        checked = now()
        key = str(uuid.uuid4())
        record = save_key(jid, device, key)
        if preview_expired(preview):
            raise CoffeeError("expired")
        _report(jid, "starting", {"checked": checked,
                                  "httpReused": getattr(client, "http_reused", None)})
        if preview_expired(preview):
            raise CoffeeError("expired")
        started = True
        try:
            receipt = client.call("start_brew", proposal_id=preview["proposal"], idempotency_key=key)
        except CoffeeError as error:
            if error.code == "rejected":
                _report(jid, "error", {"detail": "机器拒绝本次启动"})
                return
            receipt = {}
            if error.retry_after:
                time.sleep(error.retry_after)
        msg_id = receipt.get("msg_id")
        _report(jid, "submitted" if msg_id else "uncertain",
                {"httpReused": getattr(client, "http_reused", None) if msg_id else None})
        if msg_id:
            try:
                with record.with_suffix(".receipt").open("x", encoding="utf-8") as file:
                    json.dump({"msg_id": msg_id, "brew_id": receipt.get("brew_id")}, file)
            except OSError:
                pass  # The lookup key is already durable. Keep observing the live command.
        follow(jid, client, device, key, msg_id, with_milk=with_milk,
               action_order=preview.get("action_order"))
    except Exception as error:
        if started:
            _report(jid, "uncertain", {})
        else:
            reason = {"expired": "方案已过期，请重新确认", "not_ready": "设备未就绪"}.get(
                getattr(error, "code", None), "启动前检查失败，未发送指令")
            _report(jid, "error", {"detail": reason})
    finally:
        client.close()


def has_milk(body):
    steps = (body.get("recipe") or {}).get("steps", [])
    return body.get("recipeKey") in {"latte", "cappuccino", "macchiato"} or any(
        step.get("action") == "make_milk_foam" for step in steps)


FINISHING = {"cleaning", "awaiting_completion"}
MILK_PHASES = {"steam_preheat", "steaming", "make_milk_foam"}
ACTIVE = {"running", "executing", "in_progress", "working", "brewing", "grinding",
          "extracting", "dispensing", "processing", "active"}


@live_status.passive
def confirmed_order(proposal):
    """Keep only the relative order of one milk step and one extraction."""
    steps = proposal.get("execution_steps")
    if not isinstance(steps, list) or not all(isinstance(s, dict) for s in steps):
        return None
    actions = [s.get("action") for s in steps]
    if (actions.count("make_milk_foam") != 1 or actions.count("brew_espresso") != 1
            or any(a not in {"grind_beans", "make_milk_foam", "pre_infusion",
                             "brew_espresso", "dispense_hot_water", "eject_grounds"} for a in actions)):
        return None
    # Reject partial numbering or disagreement between array and sequence numbers.
    if any("step" in s for s in steps):
        if any(type(s.get("step")) is not int or s["step"] != i for i, s in enumerate(steps, 1)):
            return None
    milk, coffee = actions.index("make_milk_foam"), actions.index("brew_espresso")
    if "pre_infusion" in actions:
        pre = actions.index("pre_infusion")
        if actions.count("pre_infusion") != 1 or pre >= coffee or (milk < coffee and pre < milk):
            return None
    return "milk_first" if milk < coffee else "coffee_first"


class ActionGuard:
    """Per-follow observation history. Never selects an action or schedules a poll."""
    def __init__(self, order):
        self.order = order
        self.last_at = None
        self.coffee_seen = False
        self.milk_seen = False

    def check(self, stage, candidate, stamp, raw, *, device=False):
        if stage in FINISHING or (stage == "eject_grounds" and candidate != stage):
            return "finishing"
        if candidate == "grind_beans" and (self.coffee_seen or self.milk_seen):
            return "regression"
        if candidate in MILK_PHASES:
            if self.order == "milk_first" and self.coffee_seen:
                return "recipe_regression"
            if ((stage == "make_milk_foam" and candidate != stage)
                    or (stage == "steaming" and candidate == "steam_preheat")):
                return "milk_regression"
        if candidate in {"pre_infusion", "brew_espresso"} and self.milk_seen:
            if self.order != "milk_first":
                return "recipe_regression" if self.order == "coffee_first" else "order_unknown"
            if self.last_at is None or stamp is None:
                return "missing_timestamp"
        if stage in live_status.FILTER_EXTRACTIONS:
            if candidate in {"pre_infusion", "brew_espresso"} | MILK_PHASES:
                return "regression"
            if (candidate in live_status.FILTER_EXTRACTIONS
                    and live_status.METHODS[candidate] != live_status.METHODS[stage]):
                return "recipe_regression"
        if candidate in live_status.FILTER_EXTRACTIONS and (self.milk_seen or stage == "brew_espresso"):
            return "recipe_regression"
        if candidate == "pre_infusion" and stage == "brew_espresso":
            return "regression"
        if stamp is not None:
            if self.last_at is not None and stamp <= self.last_at:
                return "duplicate_timestamp" if stamp == self.last_at else "older_timestamp"
            if live_status.freshness(raw, stamp, now(), device=device) is not True:
                return "untrusted_time"
        elif self.last_at is not None and (not device or self.order == "milk_first"):
            return "missing_timestamp"
        return None

    def remember(self, candidate, stamp):
        self.last_at = stamp
        if candidate in {"pre_infusion", "brew_espresso"} | live_status.FILTER_EXTRACTIONS:
            self.coffee_seen = True
        if candidate in MILK_PHASES:
            self.milk_seen = True


def milk_action(action, phase):
    # Steam is observable before actual frothing. Never infer milk flow from temperature.
    if action == "make_milk_foam":
        if phase in {"heating", "preheating", "heating_up", "warming_up"}:
            return "steam_preheat"
        if phase in ACTIVE or phase in {"steaming", "frothing"}:
            return "make_milk_foam"
    if phase == "steaming" or (action == "steaming" and phase in ACTIVE):
        return "steaming"
    return None


def observe_device(jid, client, device, previous, msg_id=None, guard=None):
    """A fresh device snapshot can refine the display, never finalize the command."""
    context = client.call("get_device_context", device_id=device)
    live_status.mirror.context(context, device, jid)
    state = context.get("state") or {}
    temp = live_status.obj(live_status.obj(state).get("boiler")).get("current_temp")
    if not isinstance(state, dict) or context.get("device_id", device) != device:
        diagnose_temperature(jid, "boiler", "identity_mismatch" if isinstance(state, dict) else "invalid_snapshot", temp)
        return previous
    if context.get("freshness") != "fresh" or not state.get("online") or state.get("error_code"):
        if state.get("error_code"):
            reason = "upstream_error"
        elif context.get("freshness") == "stale":
            reason = "stale_snapshot"
        elif state.get("online") is False:
            reason = "device_offline"
        else:
            reason = "untrusted_snapshot"
        diagnose_temperature(jid, "boiler", reason, temp)
        return previous
    task = state.get("current_task")
    if isinstance(task, dict) and task.get("msg_id") and task["msg_id"] != msg_id:
        diagnose_temperature(jid, "boiler", "task_mismatch", temp)
        return previous
    reported_at = context.get("observed_at")
    stamp = live_status.timestamp(reported_at)
    phase = state.get("state")
    if phase not in ("brewing", "grinding", "steaming", "preheating", "heating"):
        diagnose_temperature(jid, "boiler", "inactive_phase", temp)
    elif not msg_id or not isinstance(task, dict) or task.get("msg_id") != msg_id:
        diagnose_temperature(jid, "boiler", "missing_task", temp)
    else:
        observe_temperature(jid, temp, "boiler", reported_at, context)
    metrics = {"temp": temp, "tempSource": "boiler"} if finite_number(temp) else {}
    if previous is None:
        # Before the first action, idle and generic brewing prove nothing.
        if (not msg_id or not isinstance(task, dict) or task.get("msg_id") != msg_id
                or phase not in {"brewing", "grinding"}):
            return None
        progress = task.get("progress") or task
        if (isinstance(progress, dict) and progress.get("state") in ACTIVE
                and (progress.get("action") == "grind_beans" or
                     (not progress.get("action") and progress.get("state") == "grinding"))):
            if guard:
                if guard.check(previous, "grind_beans", stamp, context, device=True):
                    return previous
                guard.remember("grind_beans", stamp)
            _report(jid, "brewing", {"action": "grind_beans", "source": "device", **metrics}, context=context)
            return "grind_beans"
        return None
    if phase in {"brewing", "steaming"} and previous not in FINISHING and previous != "eject_grounds":
        progress = (task.get("progress") or task) if isinstance(task, dict) else {}
        action = None
        if isinstance(progress, dict):
            action = milk_action(progress.get("action"), progress.get("state") or phase)
        if phase == "steaming" and action != "make_milk_foam":
            action = "steaming"
        if action:
            observed = action
            if previous == "make_milk_foam" or (previous == "steaming" and action == "steam_preheat"):
                action = previous
            if guard and action == observed:
                if guard.check(previous, action, stamp, context, device=True):
                    return previous
                guard.remember(action, stamp)
            _report(jid, "brewing", {"action": action, "source": "device", **metrics},
                    context=context, held=action != observed)
            return action
    if task or previous == "awaiting_completion":
        return previous
    phase = {"cleaning": "cleaning", "idle": "awaiting_completion"}.get(phase)
    if not phase:
        return previous
    _report(jid, phase, metrics, context=context)
    return phase


def follow(jid, client, device, key, msg_id, with_milk=False, action_order=None):
    guard = ActionGuard(action_order)
    begin = time.monotonic()
    failures = 0
    stage = None
    polls = 0
    accepted = bool(msg_id)
    lead = 0
    while time.monotonic() - begin < 600:
        interval = 2.5 if time.monotonic() - begin < 30 else 10
        if accepted and polls == 0:
            lead = interval - 2
            time.sleep(2)
        elif accepted and polls == 1 and not stage and not failures and interval != 10:
            # Anchor the second poll to the first request, not its response.
            # Only sample once, and skip it if the first read was slow.
            cycle = time.monotonic()
            deadline = poll_start + 2
            if time.monotonic() < poll_start + 1:
                time.sleep(max(0, poll_start + 1 - time.monotonic()))
                try:
                    stage = observe_device(jid, client, device, None, msg_id, guard)
                except CoffeeError as error:
                    diagnose_temperature(jid, "boiler", "query_error")
                    live_status.mirror.lost(jid)
                    deadline = max(deadline, time.monotonic() + error.retry_after)
                except (OSError, ValueError):
                    diagnose_temperature(jid, "boiler", "query_error")
                    live_status.mirror.lost(jid)
            time.sleep(max(0, deadline - time.monotonic()))
            lead = max(0, lead + interval - (time.monotonic() - cycle))
        elif interval == 10 and stage and not failures and stage != "awaiting_completion":
            # Keep command polling on its normal schedule. Sample milk drinks twice
            # in each long gap so steam is visible even without an action receipt.
            cycle = time.monotonic()
            deadline = cycle + interval
            offsets = (2.5, 7.5) if with_milk and stage not in FINISHING else (5,)
            for offset in offsets:
                time.sleep(max(0, cycle + offset - time.monotonic()))
                try:
                    stage = observe_device(jid, client, device, stage, msg_id, guard)
                except CoffeeError as error:
                    diagnose_temperature(jid, "boiler", "query_error")
                    live_status.mirror.lost(jid)
                    deadline = max(deadline, time.monotonic() + error.retry_after)
                    break
                except (OSError, ValueError):
                    diagnose_temperature(jid, "boiler", "query_error")
                    live_status.mirror.lost(jid)
                    break
                if stage in FINISHING or time.monotonic() >= deadline:
                    break
            time.sleep(max(0, deadline - time.monotonic()))
        else:
            # Restore the original cadence once working. Shifting the later
            # 10-second polls earlier can miss an entire completion window.
            if stage and interval < 10 and lead:
                adjustment = min(lead, max(0, 3 - interval - (time.monotonic() - poll_start)))
                interval += adjustment
                lead -= adjustment
            time.sleep(interval)
        polls += 1
        poll_start = time.monotonic()
        if polls == 1:
            sent = now()
        try:
            result = client.call("get_command_result", device_id=device,
                                 **({"msg_id": msg_id} if msg_id else {"idempotency_key": key}))
        except CoffeeError as error:
            diagnose_temperature(jid, "progress", "query_error")
            live_status.mirror.lost(jid)
            failures += 1
            if failures >= 3:
                break
            if error.retry_after:
                time.sleep(error.retry_after)
            continue
        progress = result.get("progress")
        temp = live_status.obj(progress).get("current_temp")
        if result.get("device_id", device) != device or (msg_id and result.get("msg_id", msg_id) != msg_id):
            diagnose_temperature(jid, "progress", "identity_mismatch", temp)
            break
        if not msg_id:
            msg_id = result.get("msg_id")
            if not msg_id:
                diagnose_temperature(jid, "progress", "missing_task", temp)
                failures += 1
                if failures >= 3:
                    break
                continue
            _report(jid, "submitted", {})
        failures = 0
        live_status.mirror.command_evidence(jid, result, order=guard.order)
        status, ack = result.get("status"), result.get("device_ack_status")
        if status == ack == "completed":
            receipt = {"status": status, "device_ack_status": ack}
            elapsed = result.get("work_elapsed_seconds")
            if finite_number(elapsed) and elapsed >= 0:
                receipt["elapsed"] = elapsed
            _report(jid, "done", receipt, command=result)
            return
        if "failed" in (status, ack):
            _report(jid, "error", {"detail": "机器报告冲煮失败"}, command=result)
            return
        if {status, ack} & {"stopped", "aborted", "cancelled"}:
            _report(jid, "aborted", {}, command=result)
            return
        if stage in FINISHING:
            diagnose_temperature(jid, "progress", "inactive_phase", temp)
            live_status.mirror.filtered(jid, "finishing")
            # A delayed action from the last command poll must not undo the
            # more recent device observation. Terminal results above still win.
            continue
        if not isinstance(progress, dict):
            diagnose_temperature(jid, "progress", "missing_progress" if progress is None else "invalid_progress")
            progress = {}
            has_progress = False
        else:
            has_progress = True
        phase, action = progress.get("state"), progress.get("action")
        if action is not None and not isinstance(action, str):
            diagnose_temperature(jid, "progress", "invalid_progress", temp)
            live_status.mirror.filtered(jid, "unsupported_action")
            continue
        if phase is not None and not isinstance(phase, str):
            diagnose_temperature(jid, "progress", "invalid_progress", temp)
            live_status.mirror.filtered(jid, "inactive")
            continue
        metrics = {}
        if accepted and polls == 1:
            metrics.update(firstPollSent=sent, firstPollReceived=now())
            if phase in {"queued", "pending", "waiting"}:
                metrics["firstPollPhase"] = phase
        if finite_number(temp):
            metrics["temp"] = temp
        milk = milk_action(action, phase)
        heating = not stage and {phase, action} & {"preheating", "heating", "heating_up", "warming_up"}
        reported_at = progress.get("reported_at")
        stamp = live_status.timestamp(reported_at)
        if phase in ACTIVE or heating or milk:
            observe_temperature(jid, temp, "progress", reported_at, result)
        elif has_progress:
            diagnose_temperature(jid, "progress", "inactive_phase", temp)
        candidate = milk
        if not candidate and not heating and phase in ACTIVE:
            candidate = action or ("grind_beans" if phase == "grinding" else None)
        if candidate:
            if candidate not in live_status.ACTIONS:
                live_status.mirror.filtered(jid, "unsupported_action")
                continue
            reason = guard.check(stage, candidate, stamp, result)
            if reason:
                live_status.mirror.filtered(jid, reason)
                continue
            stage = candidate
            guard.remember(stage, stamp)
            _report(jid, "brewing", {"action": stage, "source": "command", **metrics}, command=result)
        elif heating:
            _report(jid, "preheating", metrics, command=result)
        else:
            live_status.mirror.filtered(jid, "inactive")
            if not stage and (polls == 1 or phase in {"queued", "pending", "waiting"}):
                if server.read_status()[jid]["state"] == "submitted":
                    _report(jid, "submitted", metrics, command=result)
    _report(jid, "uncertain", {})


live = LiveBrew()
