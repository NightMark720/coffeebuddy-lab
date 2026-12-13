"""Local connection preferences. No OAuth credentials or pairing codes on disk."""
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import sys
import time
import uuid
from contextlib import closing

from coffee_mcp import CoffeeError, CoffeeMCP
from direct_mcp import Authorization, DirectMCP
from library import library_path


class Vault:
    """Optional OS credential store. No generic/plaintext keyring fallback."""
    def __init__(self, path):
        self.account = hashlib.sha256(str(path).encode()).hexdigest()
        self.store = None
        try:
            if sys.platform == "darwin":
                from keyring.backends.macOS import Keyring
                self.store = Keyring()
            if sys.platform == "win32":
                from keyring.backends.Windows import WinVaultKeyring
                self.store = WinVaultKeyring()
        except Exception:
            self.store = None
        self.persisted = False

    def load(self):
        if self.store:
            try:
                value = self.store.get_password("CoffeeBuddy Lab", self.account)
                if value:
                    data = json.loads(value)
                    if data.get("client") and data.get("refresh"):
                        self.persisted = True
                        return data
            except Exception:
                self.store = None

    def save(self, data):
        if self.store:
            try:
                self.store.set_password("CoffeeBuddy Lab", self.account, json.dumps(data))
                self.persisted = True
            except Exception:
                self.persisted = False

    def clear(self):
        if self.store:
            try:
                if self.store.get_password("CoffeeBuddy Lab", self.account):
                    self.store.delete_password("CoffeeBuddy Lab", self.account)
            except Exception as exc:
                raise CoffeeError("storage") from exc
        self.persisted = False


class Connection:
    def __init__(self):
        self.path = library_path().resolve().with_name("connection.json")
        if Path(__file__).resolve().parent in self.path.parents:
            raise CoffeeError("storage")
        self.codex = bool(shutil.which("codex"))
        self.mode = "codex" if self.codex else "direct"
        if self.path.exists():
            self.mode = json.loads(self.path.read_text(encoding="utf-8"))["mode"]
            if self.mode not in ("direct", "codex"):
                raise CoffeeError("storage")
        self._auth = None
        self.version = secrets.token_hex(12)
        self.pairs = {}

    @property
    def auth(self):
        if self._auth is None:
            self._auth = Authorization(Vault(self.path))
        return self._auth

    def client(self):
        if self.mode == "codex":
            if not self.codex:
                raise CoffeeError("codex_missing")
            return CoffeeMCP()
        if not self.auth.credentials:
            raise CoffeeError("login")
        return DirectMCP(self.auth)

    def status(self):
        direct = self.mode == "direct"
        return {"mode": self.mode, "version": self.version, "codex": self.codex,
                "authorized": bool(self.auth.credentials) if direct else False,
                "persistent": bool(self.auth.vault.persisted) if direct else False}

    def save_mode(self, mode):
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps({"mode": mode}), encoding="utf-8")
        os.replace(tmp, self.path)

    def change(self):
        self.version = secrets.token_hex(12)
        self.pairs.clear()

    def check(self, body):
        if body.get("version") != self.version:
            raise CoffeeError("changed")

    def device_list(self, devices):
        return {**self.status(), "devices": [
            {"id": d["device_id"], "name": d.get("nickname") or "CoffeeBuddy · " + d["device_id"][-4:],
             "online": d.get("online")} for d in devices],
            "preferred": os.environ.get("COFFEEBUDDY_DEVICE_ID", "").strip()}

    def run(self, action, body, redirect):
        if action == "status":
            return self.status()
        if action == "callback":
            if self.mode != "direct":
                raise CoffeeError("changed")
            self.auth.complete(body, redirect)
            self.change()
            return {}
        self.check(body)
        if action == "switch":
            mode = body["mode"]
            if mode not in ("codex", "direct"):
                raise ValueError()
            if mode == "codex" and not self.codex:
                raise CoffeeError("codex_missing")
            self.save_mode(mode)
            if self._auth:
                self._auth.pending = None
            self.mode = mode
            self.change()
            return self.status()
        if action in ("login", "logout"):
            if self.mode != "direct":
                raise CoffeeError("changed")
            if action == "login":
                self.save_mode(self.mode)
                return {"url": self.auth.begin(redirect)}
            revoked = self.auth.logout()
            self.change()
            return {**self.status(), "revoked": revoked}
        if action == "devices":
            with closing(self.client()) as client:
                devices = client.call("list_devices")["devices"]
            return self.device_list(devices)
        if action == "pair":
            code = body.get("code")
            if not isinstance(code, str) or not re.fullmatch("[0-9]{6}", code):
                raise CoffeeError("pair_code")
            with closing(self.client()) as client:
                self.pairs = {k: v for k, v in self.pairs.items() if v[1] > time.monotonic()}
                lookup = code in self.pairs
                key, _ = self.pairs.setdefault(code, (str(uuid.uuid4()), time.monotonic() + 600))
                try:
                    data = client.call("bind_device", pair_code=code, idempotency_key=key, lookup_only=lookup)
                except CoffeeError as exc:
                    if exc.code == "rate_limited":
                        raise
                    raise CoffeeError("pair_check") from exc
                if not data.get("device_id"):
                    raise CoffeeError("pair_check")
                return {"paired": data["device_id"]}
        raise ValueError()
