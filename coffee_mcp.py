"""Shared CoffeeBuddy tool contract and the existing Codex CLI transport."""
import json
import math
import shutil
import subprocess
import threading


PREPARE_ERRORS = {"capability_unsupported", "invalid_params", "device_not_ready",
                  "proposal_expired", "connection"}


class CoffeeError(Exception):
    def __init__(self, code="connection", retry_after=0):
        self.code = code
        self.retry_after = retry_after
        super().__init__(code)


class ToolClient:
    def check_tools(self, tools):
        schema = tools.get("start_brew", {}).get("inputSchema", {})
        if set(schema.get("required", [])) != {"proposal_id", "idempotency_key"}:
            raise CoffeeError("connection")

    def call(self, name, **arguments):
        if name not in {"list_devices", "get_device_context", "prepare_brew",
                         "start_brew", "get_command_result", "bind_device"}:
            raise ValueError("Unsupported operation")
        if name == "start_brew" and set(arguments) != {"proposal_id", "idempotency_key"}:
            raise ValueError("Invalid start arguments")
        if name == "bind_device" and set(arguments) != {"pair_code", "idempotency_key", "lookup_only"}:
            raise ValueError("Invalid pairing arguments")
        result = self.invoke(name, arguments)
        reply = result.get("structuredContent") or result.get("structured_content") or {}
        if not isinstance(reply, dict) or "ok" not in reply:
            for item in result.get("content", []):
                try:
                    reply = json.loads(item.get("text", ""))
                except ValueError:
                    continue
                if isinstance(reply, dict) and "ok" in reply:
                    break
        if not isinstance(reply, dict):
            raise CoffeeError("prepare_failed" if name == "prepare_brew" else "connection")
        if reply.get("ok") is True and isinstance(reply.get("data"), dict):
            return reply["data"]
        error = reply.get("error") if isinstance(reply.get("error"), dict) else reply
        details = error.get("details") or {}
        retry = details.get("retry_after_sec") if isinstance(details, dict) else None
        if name == "prepare_brew":
            code = error.get("code")
            if isinstance(code, str) and code in PREPARE_ERRORS:
                raise CoffeeError(code)
            try:
                seconds = float(retry) if type(retry) in (int, float, str) else 0
            except (ValueError, OverflowError):
                seconds = 0
            if not math.isfinite(seconds) or seconds <= 0:
                seconds = 0
            if seconds or code == "rate_limited":
                raise CoffeeError("rate_limited", max(1, seconds or 10))
            raise CoffeeError("prepare_failed")
        if retry or error.get("code") == "rate_limited":
            raise CoffeeError("rate_limited", max(1, float(retry or 10)))
        raise CoffeeError("rejected" if error.get("code") in {
            "invalid_params", "proposal_expired", "invalid_proposal", "device_not_ready"
        } else "connection")


class CoffeeMCP(ToolClient):
    transport = "codex"

    def __init__(self):
        # Use the same launcher detected by the connection panel (e.g. codex.cmd on Windows).
        executable = shutil.which("codex")
        if not executable:
            raise CoffeeError("codex_missing")
        self.process = subprocess.Popen(
            [executable, "app-server", "--stdio"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, text=True, encoding="utf-8")
        self.next_id = 0
        try:
            self.rpc("initialize", {"clientInfo": {"name": "coffee_lab", "version": "1"},
                                    "capabilities": {"experimentalApi": True}})
            self.send({"method": "initialized", "params": {}})
            self.thread = self.rpc("thread/start", {
                "ephemeral": True, "sandbox": "read-only", "approvalPolicy": "never",
            })["thread"]["id"]
            inventory = self.rpc("mcpServerStatus/list", {
                "threadId": self.thread, "serverName": "coffeebuddy", "detail": "toolsAndAuthOnly",
            })
            tools = next((item["tools"] for item in inventory["data"]
                          if item["name"] == "coffeebuddy"), {})
            self.check_tools(tools)
        except Exception:
            self.close()
            raise

    def close(self):
        self.process.kill()
        self.process.wait()
        self.process.stdin.close()
        self.process.stdout.close()

    def send(self, message):
        print(json.dumps(message), file=self.process.stdin, flush=True)

    def rpc(self, method, params):
        self.next_id += 1
        deadline = threading.Timer(18, self.process.kill)
        deadline.start()
        try:
            self.send({"method": method, "params": params, "id": self.next_id})
            for line in self.process.stdout:
                msg = json.loads(line)
                if "method" in msg or msg.get("id") != self.next_id:
                    continue
                if "result" not in msg:
                    raise CoffeeError()
                return msg["result"]
            raise CoffeeError()
        finally:
            deadline.cancel()

    def invoke(self, name, arguments):
        return self.rpc("mcpServer/tool/call", {
            "threadId": self.thread, "server": "coffeebuddy", "tool": name, "arguments": arguments,
        })
