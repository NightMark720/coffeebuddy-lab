"""Process-local display data. No controller, storage or network dependencies."""
from copy import deepcopy
from datetime import datetime
from functools import wraps
from hashlib import sha256
import secrets
import threading
import time


# Display ceiling borrowed from the Lab UI. Local receipt alone never proves freshness.
MAX_AGE = 20
DRINKS = {"espresso", "americano", "lungo", "latte", "cappuccino", "macchiato", "cold_brew"}
FILTER_EXTRACTIONS = {"cold_brew", "brew_cold_brew", "drip_coffee", "brew_drip_coffee"}
ACTIONS = FILTER_EXTRACTIONS | {"grind_beans", "pre_infusion", "brew_espresso", "steam_preheat",
           "steaming", "make_milk_foam", "dispense_hot_water", "eject_grounds"}
METHODS = {"brew_espresso": "espresso", "cold_brew": "cold_brew", "brew_cold_brew": "cold_brew",
           "drip_coffee": "drip_coffee", "brew_drip_coffee": "drip_coffee"}
TERMINAL = {"done", "error", "aborted"}
FILTER_REASONS = {"finishing", "regression", "milk_regression", "recipe_regression", "order_unknown",
                  "duplicate_timestamp", "older_timestamp", "missing_timestamp", "untrusted_time",
                  "inactive", "unsupported_action", "terminal"}


def passive(fn):
    """An optional display observation must never fail an order or its tracking."""
    @wraps(fn)
    def guarded(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except Exception:
            # Upstream data may be private. Do not log the payload or exception.
            return None
    return guarded


def obj(value):
    return value if isinstance(value, dict) else {}


def number(value, low, high):
    if type(value) in (float, int) and low <= value <= high:
        return value


@passive
def targets(proposal):
    """Copy only explicit execution targets. Do not parse summaries or request defaults."""
    steps = proposal.get("execution_steps")
    if not isinstance(steps, list) or not steps:
        return None
    grind = [obj(s.get("params")) for s in steps if obj(s).get("action") == "grind_beans"]
    extracts = [s for s in steps if obj(s).get("action") in METHODS]
    # A stage target does not establish the preheat setting.
    recipe = {"method": None, "grams": number(grind[0].get("grams"), 5, 14) if len(grind) == 1 else None,
              "temperature": None, "stages": None}
    if len(extracts) == 1:
        step = extracts[0]
        recipe["method"] = METHODS[step["action"]]
        params = obj(step.get("params"))
        stages = params.get("stages")
        if recipe["method"] == "espresso" and isinstance(stages, list) and 1 <= len(stages) <= 6:
            recipe["stages"] = [{"temperature": number(obj(s).get("temperature"), 0, 100),
                                 "pressure": number(obj(s).get("pressure"), 1, 12)} for s in stages]
    return recipe


def timestamp(value):
    """Accept Unix seconds or an explicitly zoned ISO timestamp. Never guess units."""
    if isinstance(value, str):
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            value = parsed.timestamp() if parsed.tzinfo else None
        except (ValueError, OverflowError, OSError):
            return None
    if type(value) in (float, int) and 0 < value < 10**11:
        return value


def freshness(data, stamp, received, *, device=False):
    if data.get("state_available") is False:
        return False
    flag = data.get("freshness")
    if flag == "stale":
        return False
    if flag is not None and flag != "fresh":
        return None
    if stamp is not None:
        return 0 <= received - stamp < MAX_AGE
    return True if device and flag == "fresh" and data.get("observed_at") is None else None


def alarm_changes(context):
    # No verified X8 code/clear mappings yet. A01..A03 are display names only.
    return {}


def diagnostics():
    return {"execution_steps": None, "extraction_step_seen": False, "extraction_step_changed": None,
            "command_progress_at": None,
            "action_order": None, "command_action": None, "command_action_accepted": None,
            "command_filter_reason": None,
            "blockers_present": None, "device_error_present": None, "command_error_present": None,
            "state_available": None, "device_observed_at": None}


class LiveStatus:
    def __init__(self):
        self._lock = threading.Lock()
        self._job = None
        self._step = None
        self._step_at = None
        self._deadline = None
        self._last_report = None
        self._last_device = None
        self._data = {
            "session": secrets.token_hex(12), "cup": 0, "revision": 0,
            "state": None, "action": None, "source": None, "reported_at": None,
            "received_at": None, "fresh": None, "drink_type": None, "recipe": None,
            "stale_reason": None, "last_successful_poll_at": None,
            "verified_stage": None, "status": None, "device_ack_status": None,
            "alarms": {"A01": None, "A02": None, "A03": None}, "evidence": diagnostics(),
        }

    def _matches(self, jid):
        return self._job == sha256(jid.encode()).digest()

    def _update(self, **changes):
        if any(self._data[k] != v for k, v in changes.items()):
            self._data.update(changes)
            # Reserve the intermediate revision for expiry without mutating on GET.
            self._data["revision"] += 2

    @passive
    def begin(self, jid, drink, recipe):
        with self._lock:
            if self._matches(jid):
                return
            self._job = sha256(jid.encode()).digest()
            self._last_report = self._step = self._step_at = self._deadline = None
            info = diagnostics()
            info["execution_steps"] = recipe is not None
            self._update(cup=self._data["cup"] + 1, state="prepared", action=None, source="lab",
                         recipe=recipe, drink_type=drink if drink in DRINKS else None,
                         reported_at=None, received_at=round(time.time(), 3), fresh=None,
                         stale_reason=None, last_successful_poll_at=None,
                         status=None, device_ack_status=None, verified_stage=None, evidence=info)

    @passive
    def context(self, context, device, jid=None):
        """Only inspect the existing preflight or follow-up read, even if it blocks brewing."""
        if context.get("device_id", device) != device:
            return
        state = obj(context.get("state"))
        stamp = timestamp(context.get("observed_at"))
        available = context.get("state_available")
        valid = freshness(context, stamp, time.time(), device=True)
        with self._lock:
            if jid is not None and not self._matches(jid):
                return
            if jid and (valid is False or state.get("online") is False or state.get("error_code")):
                reason = "unknown" if state.get("error_code") else "missing_evidence"
                if (state.get("online") is False and valid is True
                        and (stamp is None or self._last_device is None or stamp > self._last_device)
                        and (stamp is None or self._last_report is None or stamp >= self._last_report)):
                    reason = "device_offline"
                self._invalidate(reason)
            if stamp is not None and self._last_device is not None and stamp <= self._last_device:
                return
            if valid is True and stamp is not None:
                self._last_device = stamp
            info = dict(self._data["evidence"], device_observed_at=stamp,
                        state_available=available if type(available) is bool else None,
                        blockers_present=bool(context["blockers"]) if isinstance(context.get("blockers"), list) else None,
                        device_error_present=bool(state["error_code"]) if "error_code" in state else None)
            alarms = self._data["alarms"].copy()
            if valid is True and stamp is not None and state.get("online") is True:
                for code, value in alarm_changes(context).items():
                    if code in alarms and type(value) is bool:
                        alarms[code] = value
            if alarms != self._data["alarms"] and not jid and self._data["state"] in TERMINAL | {None}:
                self._deadline = time.monotonic() + MAX_AGE - (time.time() - stamp)
                self._update(state=None, status=None, device_ack_status=None, source="device",
                             reported_at=stamp, received_at=round(time.time(), 3), fresh=True, stale_reason=None)
            self._update(alarms=alarms, evidence=info)

    def _reason(self, reason):
        # A duplicate or weak observation cannot clear a fault. Only a new
        # accepted observation, cup change or terminal result may do so.
        previous = self._data["stale_reason"]
        if reason not in ("device_offline", "upstream_error") and previous in (
                "device_offline", "upstream_error", "unknown"):
            return previous
        return reason

    def _invalidate(self, reason):
        if self._data["state"] not in TERMINAL:
            self._deadline = None
            reason = "uncertain" if self._data["state"] == "uncertain" else self._reason(reason)
            self._update(action=None, fresh=False, stale_reason=reason)

    @passive
    def lost(self, jid):
        with self._lock:
            if self._matches(jid):
                self._invalidate("upstream_error")

    @passive
    def command_evidence(self, jid, command, *, order=None):
        # An error may be present even when Lab has no new action to publish.
        with self._lock:
            if not self._matches(jid) or self._data["state"] in TERMINAL:
                return
            # follow() has already checked device and command identity. Poll
            # completion is independent of the accepted action and its deadline.
            info = self._data["evidence"].copy()
            progress = obj(command.get("progress"))
            action = progress.get("action")
            info.update(command_progress_at=timestamp(progress.get("reported_at")),
                        action_order=order if order in ("coffee_first", "milk_first") else None,
                        command_action=action if isinstance(action, str) and action in ACTIONS else None,
                        command_action_accepted=None, command_filter_reason=None)
            if "error_code" in command:
                info["command_error_present"] = bool(command["error_code"])
            self._update(last_successful_poll_at=round(time.time(), 3), evidence=info)

    @passive
    def filtered(self, jid, reason):
        with self._lock:
            if self._matches(jid) and self._data["state"] not in TERMINAL and reason in FILTER_REASONS:
                self._update(evidence=dict(self._data["evidence"], command_action_accepted=False,
                                           command_filter_reason=reason))

    @passive
    def report(self, jid, result, *, command=None, context=None):
        """Observe only accepted Lab transitions. Never derive the next stage."""
        with self._lock:
            if not self._matches(jid) or self._data["state"] in TERMINAL:
                return
            state = result["state"]
            done = state == "done"
            if done and not (result.get("status") == result.get("device_ack_status") == "completed"):
                return
            action = result.get("action")
            action = action if state == "brewing" and action in ACTIONS else None
            source = "command" if command is not None else "device" if context is not None else "lab"
            raw = command if command is not None else obj(context)
            progress = obj(raw.get("progress"))
            received = result["at"]
            stamp = timestamp(context.get("observed_at") if context is not None else
                              progress.get("reported_at") if state not in TERMINAL else raw.get("reported_at"))
            info = self._data["evidence"].copy()
            fresh = freshness(raw, stamp, received, device=context is not None)
            if command is not None and state in TERMINAL and info["command_action"] is not None:
                info.update(command_action_accepted=False, command_filter_reason="terminal")
            if state == "uncertain":
                fresh = False
            if state not in TERMINAL and stamp is not None:
                if self._last_report is not None and stamp <= self._last_report:
                    if command is not None and action and info["command_progress_at"] == stamp:
                        reason = "duplicate_timestamp" if stamp == self._last_report else "older_timestamp"
                        self._update(evidence=dict(info, command_action_accepted=False, command_filter_reason=reason))
                    if stamp == self._last_report and fresh is False:
                        aged = (received - stamp >= MAX_AGE and stamp == self._data["reported_at"]
                                and (self._deadline is not None or self._data["stale_reason"] == "age_expired")
                                and raw.get("state_available") is not False and raw.get("freshness") != "stale")
                        self._invalidate("age_expired" if aged else "missing_evidence")
                    return
                if fresh is True:
                    self._last_report = stamp
            # Inspect the accepted action before masking stale display data. Compare
            # only ordered, distinct command timestamps, never infer a pressure stage.
            if action == "brew_espresso" and type(progress.get("step")) is int:
                step = progress["step"]
                if stamp is not None and (self._step_at is None or stamp > self._step_at):
                    if self._step is not None and not info["extraction_step_changed"]:
                        info["extraction_step_changed"] = step != self._step
                    self._step, self._step_at = step, stamp
                info["extraction_step_seen"] = True
            if fresh is False:
                action = None
            if command is not None and state == "brewing":
                accepted = fresh is True and action is not None
                info.update(command_action_accepted=accepted, command_filter_reason=None if accepted else
                            ("missing_timestamp" if stamp is None else "untrusted_time"))
            reason = None
            if state == "uncertain":
                reason = "uncertain"
            elif state not in TERMINAL and source != "lab" and fresh is not True:
                # A first observation already out of date never established a
                # trusted action in this cup. It cannot authorize continuity.
                reason = self._reason("missing_evidence")
            # A repeated, undated action is not a new upstream observation.
            changes = dict(state=state, action=action, source=source, reported_at=stamp, fresh=fresh,
                           status="completed" if done else None, device_ack_status="completed" if done else None,
                           evidence=info, stale_reason=reason)
            if any(self._data[k] != v for k, v in changes.items()):
                self._deadline = None
                if fresh is True:
                    self._deadline = time.monotonic() + MAX_AGE - (received - stamp if stamp is not None else 0)
                if state in TERMINAL:
                    changes.update(recipe=None, drink_type=None)
                self._update(**changes, received_at=received)

    def snapshot(self):
        with self._lock:
            data = deepcopy(self._data)
            if self._deadline is not None and time.monotonic() >= self._deadline:
                data.update(fresh=False, action=None, stale_reason="age_expired",
                            revision=data["revision"] + 1)
            if data["stale_reason"] == "age_expired" and data["evidence"]["command_error_present"]:
                data["stale_reason"] = "unknown"
            return data


mirror = LiveStatus()
