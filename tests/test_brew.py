"""Run with python3 -m unittest discover -s tests. Uses an isolated bridge only."""
import json
import os
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from unittest.mock import patch

import brew_job
import server


class BrewTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        storage = patch.multiple(server, BRIDGE=tmp.name,
                                 QUEUE=os.path.join(tmp.name, "queue.jsonl"),
                                 STATUS=os.path.join(tmp.name, "status.json"))
        storage.start()
        self.addCleanup(storage.stop)
        self.http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.addCleanup(self.http.server_close)
        threading.Thread(target=self.http.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(self.http.shutdown)

    def enqueue(self, jid):
        conn = HTTPConnection(*self.http.server_address, timeout=4)
        try:
            data = {"id": jid, "deviceId": "fixture", "confirmedAt": 100}
            conn.request("POST", "/api/brew", json.dumps(data))
            response = conn.getresponse()
            response.read()
            return response.status
        finally:
            conn.close()

    def test_concurrent_submission_and_claim(self):
        with ThreadPoolExecutor(5) as pool:
            results = list(pool.map(self.enqueue, "abcde"))
            self.assertEqual(sorted(results), [200, 409, 409, 409, 409])
            jid = server.read_queue()[0]["id"]
            self.assertEqual(self.enqueue(jid), 200)
            self.assertIsNone(brew_job.claim("other"))
            claims = list(pool.map(brew_job.claim, [jid] * 5))
            self.assertEqual(sum(bool(job) for job in claims), 1)
            self.assertEqual(len(server.read_queue()), 1)

    def test_receipts_and_times(self):
        with patch("server.time.time", return_value=100.012):
            self.assertEqual(self.enqueue("test"), 200)
        with patch("brew_job.time.time", return_value=101):
            brew_job.claim()
        for at, state in enumerate(("preparing", "prepared", "starting", "submitted", "preheating"), 102):
            with patch("brew_job.time.time", return_value=at):
                brew_job.report("test", state, {})
        with patch("brew_job.time.time", return_value=112):
            brew_job.report("test", "brewing", {"action": "grind_beans"})
        brew_job.report("test", "brewing", {"action": "brew_espresso"})
        with self.assertRaises(ValueError):
            brew_job.report("test", "done", {"status": "completed"})
        brew_job.report("test", "uncertain", {})
        self.assertEqual(self.enqueue("blocked"), 409)
        with self.assertRaises(ValueError):
            brew_job.report("test", "starting", {})
        brew_job.report("test", "done", {"status": "completed", "device_ack_status": "completed"})
        self.assertEqual(brew_job.timings("test"), {
            "enqueue": 12, "queueWait": 988, "preflight": 1000, "recipe": 1000,
            "confirmation": 1000, "submit": 1000, "untilWork": 7000,
            "observedPreheat": 6000, "totalToWork": 12000,
        })
        self.assertEqual(self.enqueue("test"), 200)
        self.assertIsNone(brew_job.claim())
        with self.assertRaises(ValueError):
            brew_job.report("test", "error", {})

    def test_unsuccessful_jobs_release_queue(self):
        for state in ("error", "aborted"):
            self.assertEqual(self.enqueue(state), 200)
            brew_job.claim()
            brew_job.report(state, state, {})
            self.assertEqual(server.read_status()[state]["state"], state)
            self.assertEqual(server.read_queue()[-1]["phase"], "done")
