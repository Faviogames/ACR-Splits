"""Private stage workflow using a fake driver, clock, game save and service."""
import tempfile
import unittest
from datetime import datetime, timezone, timedelta
from pathlib import Path
from unittest.mock import patch

from records.app import Engine, read_json, write_json


def sample(clock):
    return {"clock_ms": clock, "car": "test_car", "track_label": "test_track",
            "player": "test_player", "distance_m": 0.0, "xyz_m": [1.0, 2.0, 3.0], "speed_kmh": 10.0}


class TestStages(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.e = Engine(Path(directory.name), monitor=False)
        self.e.items = []
        self.e.online.status = lambda: {"id": "test-pilot"}
        self.e.online.access_token = lambda: "test-session"
        self.e.report = {"source_sha256": "a", "results": []}
        self.e.report_path = self.e.data / "save-reports" / "before.json"
        self.e.report_path.parent.mkdir()
        write_json(self.e.report_path, self.e.report)
        self.body = {"event": "00000000-0000-4000-8000-000000000001", "ss": 1}
        self.calls = []
        self.legs = [{"status": "open"}]
        def server(url, payload, headers):
            self.assertTrue(url.endswith("/api/championships"))
            self.assertEqual(headers["Authorization"], "Bearer test-session")
            self.calls.append(payload)
            op = payload["op"]
            if op != "race":
                self.legs = [{"status": {"start": "running", "finish": "finished", "retire": "dnf"}[op]}]
            now = datetime.now(timezone.utc)
            return {"server_now": now.isoformat(),
                    "schedule": [{"stage": "WrcgTkSS1Full", "start": (now - timedelta(seconds=2)).isoformat()}],
                    "board": [{"self": True, "legs": [dict(x) for x in self.legs]}]}
        mock = patch("records.app.request_json", server)
        mock.start()
        self.addCleanup(mock.stop)

    def act(self, op):
        data = self.e.race(dict(self.body, op=op, capture={"fake": True}, pilot="wrong"))
        return data["board"][0]["legs"][0]

    def test_reset_never_rearms(self):
        with self.assertRaisesRegex(ValueError, "grid"):
            self.act("start")
        self.e.tick(sample(0), 0)
        self.assertEqual(self.act("start")["local"], "armed")
        with self.assertRaisesRegex(ValueError, "busy"):
            self.act("start")
        self.e.tick(sample(150), .15)
        first = self.e.recorder.path
        self.e.tick(sample(0), .3)
        self.e.tick(sample(200), .5)
        self.assertEqual(read_json(first)["closed_reason"], "clock_reset")
        self.assertNotIn("rally", self.e.recorder.active)
        self.e.recorder.close("result_saved")
        self.assertEqual(self.act("race")["local"], "reset")
        with self.assertRaisesRegex(ValueError, "incomplete"):
            self.act("finish")
        self.assertFalse(any(c["op"] == "finish" for c in self.calls))

    def test_finish_only_from_bound_save(self):
        self.e.tick(sample(0), 0)
        self.act("start")
        for i in range(1, 31):
            self.e.tick(dict(sample(i*200), distance_m=i*2.3), i*.2)
        self.e.recorder.close("result_saved")
        self.e.report = {"source_sha256":"b", "results":[{"mode":"test", "stage_id":"WrcgTkSS1Full",
            "started_utc":"2026-01-01T10:00:00+00:00",
            "runs":[{"index":1, "car":"test_car", "raw_time_ms":6000, "penalty_ms":1000, "official_time_ms":7000}]}]}
        self.e.reconcile()
        self.assertEqual(self.act("race")["local"], "saved")
        self.assertFalse(any(c["op"] == "finish" for c in self.calls))
        self.e.online.status = lambda: {"id":"different"}
        with self.assertRaisesRegex(ValueError, "incomplete"):
            self.act("finish")
        self.e.online.status = lambda: {"id":"test-pilot"}
        self.assertEqual(self.act("finish")["status"], "finished")
        payload = self.calls[-1]
        self.assertEqual(set(payload), {"op", "event", "ss", "capture"})
        self.assertEqual(payload["capture"]["penalty_ms"], 1000)
        self.assertEqual(payload["capture"]["raw_time_ms"], 6000)
        self.assertEqual(payload["capture"]["stage_id"], "WrcgTkSS1Full")
        self.assertNotIn("rally", payload["capture"])

    def test_retire_and_invalid_inputs(self):
        for body in [dict(self.body, op="start", ss=True),dict(self.body, op="approve"),dict(self.body, op="start", event="bad")]:
            with self.assertRaises(ValueError):
                self.e.race(body)
        self.e.tick(sample(0), 0)
        self.act("start")
        self.assertEqual(self.act("retire")["status"], "dnf")
        self.assertIsNone(self.e.race_ticket)
        self.assertEqual(len(self.calls), 2)


if __name__ == "__main__":
    unittest.main()
