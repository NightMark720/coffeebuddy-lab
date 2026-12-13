#!/usr/bin/env python3
"""CoffeeBuddy Lab 桥接服务器
静态服务 + 冲煮队列：
  POST /api/brew/prepare、/confirm、/cancel  面板方案与单次确认
  POST /api/brew        兼容旧版手动队列
  GET  /api/status?id=  页面轮询任务状态
  GET  /api/queue       定时任务读取队列
队列与状态以文件形式落在 bridge/ 下，供 brew_job.py 认领和回写。
"""
import argparse, json, os, re, sqlite3, time, uuid
from contextlib import closing, contextmanager
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlsplit

from library import access_library

ROOT = os.path.dirname(os.path.abspath(__file__))
BRIDGE = os.path.join(ROOT, "bridge")
QUEUE = os.path.join(BRIDGE, "queue.jsonl")
STATUS = os.path.join(BRIDGE, "status.json")
os.makedirs(BRIDGE, exist_ok=True)


def default_device_id():
    """页面未指定设备时，使用 data.js 中 MACHINES 的首项。"""
    try:
        with open(os.path.join(ROOT, "js", "data.js"), encoding="utf-8") as f:
            text = f.read()
        match = re.search(r'const\s+MACHINES\s*=\s*\[\s*\{\s*id:\s*"([^"]+)"', text, re.S)
        device = match.group(1) if match else None
        return os.environ.get("COFFEEBUDDY_DEVICE_ID") if device == "auto" else device
    except OSError:
        return None


@contextmanager
def queue_lock():
    # 用 SQLite 文件锁协调 HTTP 线程和独立的执行器进程，进程退出时自动释放。
    with closing(sqlite3.connect(os.path.join(BRIDGE, ".queue.lock"))) as lock:
        lock.execute("BEGIN IMMEDIATE")
        yield


def read_queue():
    if not os.path.exists(QUEUE):
        return []
    jobs = []
    with open(QUEUE, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                jobs.append(json.loads(line))
    return jobs


def write_queue(jobs):
    tmp = QUEUE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        for j in jobs:
            f.write(json.dumps(j, ensure_ascii=False) + "\n")
    os.replace(tmp, QUEUE)


def read_status():
    if not os.path.exists(STATUS):
        return {}
    with open(STATUS, encoding="utf-8") as f:
        return json.load(f)


def write_status(st):
    tmp = STATUS + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False)
    os.replace(tmp, STATUS)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, *a):
        pass

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _personal_library(self, write=False):
        host = self.headers.get("Host", "")
        address = urlsplit("//" + host).hostname
        origin = self.headers.get("Origin")
        if self.client_address[0] not in {"127.0.0.1", "::1"} or address not in {"localhost", "127.0.0.1", "::1"}:
            return self._json(403, {"ok": False, "error": "Library is available on localhost only"})
        if origin and urlsplit(origin).netloc != host:
            return self._json(403, {"ok": False, "error": "Invalid library origin"})
        try:
            payload = None
            if write:
                length = int(self.headers.get("Content-Length", 0))
                if self.headers.get_content_type() != "application/json" or not 0 < length <= 4 * 1024 * 1024:
                    raise ValueError("Invalid library payload")
                payload = json.loads(self.rfile.read(length))
                if not isinstance(payload, dict):
                    raise ValueError("Invalid library payload")
            return self._json(200, {"ok": True, "data": access_library(payload)})
        except ValueError:
            return self._json(400, {"ok": False, "error": "Invalid library request or configuration"})
        except (OSError, sqlite3.Error):
            return self._json(500, {"ok": False, "error": "Personal library is unavailable"})

    def _live_brew(self):
        from coffee_mcp import CoffeeError
        from live_brew import live
        host = self.headers.get("Host", "")
        port = self.server.server_port
        if (self.client_address[0] not in {"127.0.0.1", "::1"}
                or host not in {f"localhost:{port}", f"127.0.0.1:{port}", f"[::1]:{port}"}
                or self.headers.get("Origin") != "http://" + host
                or self.headers.get_content_type() != "application/json"):
            return self._json(403, {"ok": False, "error": "origin"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 65536:
                raise ValueError()
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict):
                raise ValueError()
            if self.path == "/api/brew/warmup":
                live.warmup()
                result = {}
            elif self.path == "/api/brew/prepare":
                result = live.prepare(body)
            elif self.path == "/api/brew/cancel":
                live.cancel(body.get("token"))
                result = {}
            else:
                result = live.confirm(body)
        except CoffeeError as error:
            return self._json(409, {"ok": False, "error": error.code})
        except (KeyError, ValueError, TypeError):
            return self._json(400, {"ok": False, "error": "invalid"})
        except (OSError, sqlite3.Error, RuntimeError):
            return self._json(503, {"ok": False, "error": "connection"})
        return self._json(200, {"ok": True, **result})

    def do_POST(self):
        if self.path in {"/api/brew/warmup", "/api/brew/prepare", "/api/brew/confirm", "/api/brew/cancel"}:
            return self._live_brew()
        if self.path == "/api/library":
            return self._personal_library(write=True)
        if self.path == "/api/brew":
            try:
                n = int(self.headers.get("Content-Length", 0))
                payload = json.loads(self.rfile.read(n) or b"{}")
            except (ValueError, json.JSONDecodeError):
                return self._json(400, {"ok": False, "error": "bad json"})

            if not isinstance(payload, dict) or not isinstance(payload.get("id", ""), str):
                return self._json(400, {"ok": False, "error": "bad job"})
            jid = payload.get("id") or str(uuid.uuid4())
            with queue_lock():
                jobs = read_queue()
                for job in reversed(jobs):
                    if job["id"] == jid:
                        return self._json(200, {"ok": True, "id": jid})
                    if job["phase"] in ("pending", "claimed"):
                        return self._json(409, {"ok": False, "error": "busy", "job": job["id"]})
                now = round(time.time(), 3)
                timeline = {"queued": now}
                confirmed = payload.get("confirmedAt")
                if isinstance(confirmed, (int, float)) and 0 < confirmed <= now:
                    timeline["confirmed"] = confirmed
                jobs.append({
                    "id": jid, "ts": now, "phase": "pending", "source": "coffeebuddy-lab",
                    "drinkKey": payload.get("drinkKey", "custom"),
                    "name": payload.get("name", "Custom"),
                    "cn": payload.get("cn", "自定义"),
                    "recipeKey": payload.get("recipeKey"),
                    "recipe": payload.get("recipe"),
                    "deviceId": payload.get("deviceId") or default_device_id(),
                })
                st = read_status()
                st[jid] = {"state": "queued", "at": now, "timeline": timeline}
                write_status(st)
                write_queue(jobs)

            # 可选：本地 agent 钩子（bridge/agent-hook.sh 存在且可执行时），
            # 提交后立即唤起 agent 执行；定时执行器检测到钩子会自动让路。
            hook = os.path.join(BRIDGE, "agent-hook.sh")
            if os.path.exists(hook) and os.access(hook, os.X_OK):
                import subprocess
                with open(os.path.join(BRIDGE, "agent-hook.log"), "ab") as log:
                    subprocess.Popen([hook, jid, ROOT], cwd=ROOT,
                                     stdout=log, stderr=log, start_new_session=True)

            return self._json(200, {"ok": True, "id": jid})
        self._json(404, {"ok": False, "error": "not found"})

    def do_GET(self):
        if self.path == "/api/library":
            return self._personal_library()
        if self.path == "/api/queue":
            return self._json(200, {"ok": True, "jobs": read_queue()})
        if self.path.startswith("/api/status"):
            from urllib.parse import urlparse, parse_qs
            q = parse_qs(urlparse(self.path).query)
            jid = (q.get("id") or [""])[0]
            st = read_status()
            return self._json(200, {"ok": True, "status": st.get(jid, {"state": "unknown"})})
        super().do_GET()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=7100)
    args = parser.parse_args()
    ThreadingHTTPServer((args.host, args.port), Handler).serve_forever()
