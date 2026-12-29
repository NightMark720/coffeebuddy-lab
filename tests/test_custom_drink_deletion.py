"""Offline coverage for deleting custom cards without changing brew records."""

import json
import os
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import library
import live_brew
import server


KEY = "custom-fixture"


def entry(collection, key, value):
    return {"collection": collection, "key": key, "value": value}


class CustomDrinkDeletionTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        path = Path(temporary.name)
        bridge = path / "bridge"
        bridge.mkdir()
        self.enterContext(patch.dict(os.environ, {"COFFEEBUDDY_LAB_DATA_DIR": str(path / "data")}))
        self.enterContext(patch.multiple(server, BRIDGE=bridge, QUEUE=str(bridge / "queue.jsonl"),
                                         STATUS=str(bridge / "status.json")))
        self.live = live_brew.LiveBrew()
        self.enterContext(patch.object(live_brew, "live", self.live))
        self.http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.addCleanup(self.http.server_close)
        threading.Thread(target=self.http.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(self.http.shutdown)

        self.drink = {"name": "Fixture", "cardType": "espresso", "params": {"stages": [{"p": 4}, {"p": 9}]}}
        self.legacy_entries = [
            entry("drinks", KEY, self.drink),
            entry("beanSelections", KEY, "bean-fixture"),
            entry("beanCounts", "bean-fixture", 3),
            entry("cardAppearances", KEY, {"cup": "espresso-a"}),
            entry("history", "0000000000000001-custom-fixture", {"drink": KEY, "recipe": self.drink["params"]}),
        ]
        self.assertEqual(self.request({"import": self.legacy_entries})[0], 200)
        library.record_brew("fixture", {"drink": KEY, "bean": "bean-fixture", "at": 2,
                                        "recipe": self.drink["params"], "confirmedRecipe": {"source": "menu"}})

    def request(self, body=None):
        connection = HTTPConnection(*self.http.server_address, timeout=4)
        try:
            if body is None:
                connection.request("GET", "/api/library")
            else:
                connection.request("POST", "/api/library", json.dumps(body), {"Content-Type": "application/json"})
            response = connection.getresponse()
            return response.status, json.load(response)
        finally:
            connection.close()

    def test_delete_preserves_archives_and_rejects_stale_writes_and_forged_markers(self):
        original = self.request()[1]["data"]
        with ThreadPoolExecutor(4) as pool:
            results = list(pool.map(lambda _: self.request({"deleteDrink": KEY}), range(4)))
        self.assertEqual([status for status, _ in results], [200] * 4)
        hidden = dict(original, hiddenDrinks={KEY: True})
        for _, result in results:
            self.assertEqual(result["data"], hidden)
        self.assertEqual(self.request({"deleteDrink": KEY}), (200, {"ok": True, "data": hidden}))

        stale = [entry("drinks", KEY, {"name": "Stale"}), entry("beanSelections", KEY, "other-bean"),
                 entry("cardAppearances", KEY, {"cup": "other"})]
        for write in stale:
            self.assertEqual(self.request({"save": write})[0], 400)
        self.assertEqual(self.request({"import": stale + self.legacy_entries})[1]["data"], hidden)
        forged = entry("hiddenDrinks", KEY, False)
        self.assertEqual(self.request({"save": forged})[0], 400)
        self.assertEqual(self.request({"import": [forged]})[0], 400)
        self.assertEqual(self.request()[1]["data"], hidden)
        with library.open_library() as connection:
            # Older versions enumerate these rows using their original fixed collection list.
            collections = {row[0] for row in connection.execute("SELECT DISTINCT collection FROM entries")}
            self.assertLessEqual(collections, set(original) - {"hiddenDrinks"})

    def test_protects_a_pending_proposal_and_active_jobs_but_allows_expired_or_finished(self):
        with self.live.setup_lock:
            self.assertEqual(self.request({"deleteDrink": KEY})[0], 409)
        self.live.preview = {"body": {"drinkKey": KEY}, "until": time.time() + 60,
                             "deadline": time.monotonic() + 60}
        self.assertEqual(self.request({"deleteDrink": KEY})[0], 409)
        self.live.preview["deadline"] = 0
        for phase in ("pending", "claimed"):
            server.write_queue([{"id": "fixture", "drinkKey": KEY, "phase": phase}])
            self.assertEqual(self.request({"deleteDrink": KEY})[0], 409)
            self.assertEqual(self.request()[1]["data"]["hiddenDrinks"], {})
        server.write_queue([{"id": "fixture", "drinkKey": KEY, "phase": "done"}])
        self.assertEqual(self.request({"deleteDrink": KEY})[0], 200)
        self.assertEqual(server.read_queue(), [{"id": "fixture", "drinkKey": KEY, "phase": "done"}])

    def test_rejects_presets_and_unknown_cards_and_keeps_data_when_delete_fails(self):
        for key in ("espresso", "americano", "lungo", "latte", "cappuccino", "coldbrew", "drip", "custom-missing"):
            self.assertEqual(self.request({"deleteDrink": key})[0], 400)
        before = self.request()[1]["data"]
        with library.open_library() as connection:
            connection.execute("""CREATE TRIGGER fail_delete BEFORE INSERT ON hidden_drinks
                                   BEGIN SELECT RAISE(ABORT, 'simulated write failure'); END""")
        self.assertEqual(self.request({"deleteDrink": KEY})[0], 500)
        self.assertEqual(self.request()[1]["data"], before)
