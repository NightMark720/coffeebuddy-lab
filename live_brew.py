"""One displayed proposal, one explicit confirmation, at most one start."""
from datetime import datetime
import json
import os
import secrets
import threading
import time
import uuid

import brew_job
import server
from coffee_mcp import CoffeeError
from connection import Connection
from library import library_path


def now():
    return round(time.time(), 3)


def check_device(client, device):
    context = client.call("get_device_context", device_id=device)
    state = context.get("state") or {}
    if not (state.get("online") and state.get("state") == "idle" and not state.get("current_task")
            and context.get("ready") and not context.get("blockers")):
        raise CoffeeError("not_ready")


def idle_queue():
    jobs = server.read_queue()
    if any(j["phase"] in ("pending", "claimed") for j in jobs):
        raise CoffeeError("busy")
    return jobs


def expiry(value):
    if isinstance(value, str):
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            raise CoffeeError("expired")
        value = parsed.timestamp()
    if not isinstance(value, (int, float)):
        raise CoffeeError("expired")
    return min(value - 2, now() + 90)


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
            prepared = now()
            timeline.update(preparing=preparing, prepared=prepared)
            if "httpReuse" in timeline:
                timeline["httpReuse"]["prepare"] = client.http_reused
            until = expiry(proposal.get("expires_at"))
            if until <= prepared:
                raise CoffeeError("expired")
            token = secrets.token_urlsafe(32)
            timer = threading.Timer(until - prepared, self.cancel, args=(token,))
            timer.daemon = True
            with self.lock:
                if self.preview:
                    self.discard()
                self.preview = dict(client=client, token=token, timer=timer, until=until, body=body,
                                    proposal=proposal["proposal_id"], timeline=timeline)
                timer.start()
            return dict(token=token, expiresAt=until, machine=target.get("nickname") or device,
                        summary=proposal["summary"])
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
            if not preview or data.get("token") != preview["token"] or now() >= preview["until"]:
                raise CoffeeError("expired")
            if any(j["id"] == jid or j["phase"] in ("pending", "claimed") for j in jobs):
                raise CoffeeError("busy")
            self.preview = None
            preview["timer"].cancel()
            body = preview["body"]
            stamp = now()
            confirmed = data.get("confirmedAt")
            timeline = preview["timeline"]
            if not isinstance(confirmed, (int, float)) or not timeline["prepared"] <= confirmed <= stamp:
                confirmed = stamp
            timeline.update(confirmed=confirmed, queued=stamp, claimed=stamp)
            jobs.append(dict(id=jid, source="lab-confirm", phase="claimed", ts=stamp,
                             deviceId=body["deviceId"], recipeKey=body.get("recipeKey"),
                             drinkKey=body.get("drinkKey"), name=body.get("name"), cn=body.get("cn")))
            statuses = server.read_status()
            statuses[jid] = dict(state="prepared", timeline=timeline, at=stamp, direct=True)
            server.write_status(statuses)
            server.write_queue(jobs)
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
        if now() >= preview["until"]:
            raise CoffeeError("expired")
        brew_job.report(jid, "starting", {"checked": checked,
                                           "httpReused": getattr(client, "http_reused", None)})
        started = True
        try:
            receipt = client.call("start_brew", proposal_id=preview["proposal"], idempotency_key=key)
        except CoffeeError as error:
            if error.code == "rejected":
                brew_job.report(jid, "error", {"detail": "机器拒绝本次启动"})
                return
            receipt = {}
            if error.retry_after:
                time.sleep(error.retry_after)
        msg_id = receipt.get("msg_id")
        brew_job.report(jid, "submitted" if msg_id else "uncertain",
                        {"httpReused": getattr(client, "http_reused", None) if msg_id else None})
        if msg_id:
            try:
                with record.with_suffix(".receipt").open("x", encoding="utf-8") as file:
                    json.dump({"msg_id": msg_id, "brew_id": receipt.get("brew_id")}, file)
            except OSError:
                pass  # The lookup key is already durable. Keep observing the live command.
        follow(jid, client, device, key, msg_id, with_milk=with_milk)
    except Exception as error:
        if started:
            brew_job.report(jid, "uncertain", {})
        else:
            reason = {"expired": "方案已过期，请重新确认", "not_ready": "设备未就绪"}.get(
                getattr(error, "code", None), "启动前检查失败，未发送指令")
            brew_job.report(jid, "error", {"detail": reason})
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


def observe_device(jid, client, device, previous, msg_id=None):
    """A fresh device snapshot can refine the display, never finalize the command."""
    context = client.call("get_device_context", device_id=device)
    state = context.get("state") or {}
    if (not isinstance(state, dict) or context.get("device_id", device) != device or context.get("freshness") != "fresh"
            or not state.get("online") or state.get("error_code")):
        return previous
    task = state.get("current_task")
    if isinstance(task, dict) and task.get("msg_id") and task["msg_id"] != msg_id:
        return previous
    phase = state.get("state")
    temp = (state.get("boiler") or {}).get("current_temp")
    metrics = {"temp": temp, "tempSource": "boiler"} if isinstance(temp, (int, float)) else {}
    if previous is None:
        # Before the first action, idle and generic brewing prove nothing.
        if (not msg_id or not isinstance(task, dict) or task.get("msg_id") != msg_id
                or phase not in {"brewing", "grinding"}):
            return None
        progress = task.get("progress") or task
        if (isinstance(progress, dict) and progress.get("state") in ACTIVE
                and (progress.get("action") == "grind_beans" or
                     (not progress.get("action") and progress.get("state") == "grinding"))):
            brew_job.report(jid, "brewing", {"action": "grind_beans", "source": "device", **metrics})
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
            if previous == "make_milk_foam" or (previous == "steaming" and action == "steam_preheat"):
                action = previous
            brew_job.report(jid, "brewing", {"action": action, "source": "device", **metrics})
            return action
    if task or previous == "awaiting_completion":
        return previous
    phase = {"cleaning": "cleaning", "idle": "awaiting_completion"}.get(phase)
    if not phase:
        return previous
    brew_job.report(jid, phase, metrics)
    return phase


def follow(jid, client, device, key, msg_id, with_milk=False):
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
                    stage = observe_device(jid, client, device, None, msg_id)
                except CoffeeError as error:
                    deadline = max(deadline, time.monotonic() + error.retry_after)
                except (OSError, ValueError):
                    pass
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
                    stage = observe_device(jid, client, device, stage, msg_id)
                except CoffeeError as error:
                    deadline = max(deadline, time.monotonic() + error.retry_after)
                    break
                except (OSError, ValueError):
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
            failures += 1
            if failures >= 3:
                break
            if error.retry_after:
                time.sleep(error.retry_after)
            continue
        if result.get("device_id", device) != device or (msg_id and result.get("msg_id", msg_id) != msg_id):
            break
        if not msg_id:
            msg_id = result.get("msg_id")
            if not msg_id:
                failures += 1
                if failures >= 3:
                    break
                continue
            brew_job.report(jid, "submitted", {})
        failures = 0
        status, ack = result.get("status"), result.get("device_ack_status")
        if status == ack == "completed":
            receipt = {"status": status, "device_ack_status": ack}
            if isinstance(result.get("work_elapsed_seconds"), (int, float)):
                receipt["elapsed"] = result["work_elapsed_seconds"]
            brew_job.report(jid, "done", receipt)
            return
        if "failed" in (status, ack):
            brew_job.report(jid, "error", {"detail": "机器报告冲煮失败"})
            return
        if {status, ack} & {"stopped", "aborted", "cancelled"}:
            brew_job.report(jid, "aborted", {})
            return
        if stage in FINISHING:
            # A delayed action from the last command poll must not undo the
            # more recent device observation. Terminal results above still win.
            continue
        progress = result.get("progress")
        if not isinstance(progress, dict):
            progress = {}
        phase, action = progress.get("state"), progress.get("action")
        metrics = {}
        if accepted and polls == 1:
            metrics.update(firstPollSent=sent, firstPollReceived=now())
            if phase in {"queued", "pending", "waiting"}:
                metrics["firstPollPhase"] = phase
        if isinstance(progress.get("current_temp"), (int, float)):
            metrics["temp"] = progress["current_temp"]
        milk = milk_action(action, phase)
        if stage in MILK_PHASES:
            # The command can still report espresso after the device switches to steam.
            if action in {"grind_beans", "pre_infusion", "brew_espresso"} and not milk:
                continue
            if stage == "make_milk_foam" and milk in {"steam_preheat", "steaming"}:
                continue
            if stage == "steaming" and milk == "steam_preheat":
                continue
        if milk:
            stage = milk
            brew_job.report(jid, "brewing", {"action": stage, "source": "command", **metrics})
        elif not stage and {phase, action} & {"preheating", "heating", "heating_up", "warming_up"}:
            brew_job.report(jid, "preheating", metrics)
        elif (action or phase == "grinding") and phase in ACTIVE:
            action = action or "grind_beans"
            stage = action
            brew_job.report(jid, "brewing", {"action": action, "source": "command", **metrics})
        elif not stage and (polls == 1 or phase in {"queued", "pending", "waiting"}):
            if server.read_status()[jid]["state"] == "submitted":
                brew_job.report(jid, "submitted", metrics)
    brew_job.report(jid, "uncertain", {})


live = LiveBrew()
