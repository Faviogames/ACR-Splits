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
            if op == "restart":
                return {"restart_recorded": True}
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

    def test_native_client_does_not_consume_timed_start(self):
        self.e.tick(sample(0), 0)
        self.e.practice = object()
        with self.assertRaisesRegex(ValueError, "practice_client"):
            self.act("start")
        self.assertEqual(self.calls, [])
        self.assertIsNone(self.e.race_ticket)

    def test_installed_rallies_allow_scheduled_starts_unless_busy(self):
        from records.practice import Practice
        self.e.practice = Practice(self.e, "installed", None)
        self.e.tick(sample(0), 0)
        with patch.object(self.e.practice, "active_start", return_value=True):
            with self.assertRaisesRegex(ValueError, "busy"):
                self.act("start")
        self.assertFalse(self.calls)
        self.assertEqual(self.act("start")["local"], "armed")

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

    def begin_run(self):
        self.e.tick(sample(0), 0)
        self.act("start")
        self.e.tick(sample(150), .15)
        self.e.tick(sample(5120), 5.12)
        return self.e.recorder.path

    def test_restart_is_persisted_and_sent_once_for_the_same_account(self):
        path = self.begin_run()
        self.e.tick(sample(0), 5.3)
        self.e.sync_restarts()
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(read_json(path)["restart_to_ms"], 0)
        self.e.restart_paths[path] = 0
        with patch("records.app.request_json", side_effect=ValueError("offline")):
            self.e.sync_restarts()
        self.assertEqual(read_json(path)["restart_state"], "queued")
        with self.assertRaisesRegex(ValueError, "used"):
            self.act("retire")
        restored = Engine(self.e.data, monitor=False)
        self.assertIn(path, restored.restart_paths)
        restored.restart_paths[path] = 0
        restored.online.status = lambda: {"id":"someone-else"}
        restored.sync_restarts()
        self.assertEqual(len(self.calls), 1)
        restored.online = self.e.online
        restored.sync_restarts()
        restored.sync_restarts()
        self.assertEqual(self.calls[1], dict(self.body, op="restart", from_ms=5120, to_ms=0, observed_at=read_json(path)["ended_utc"]))
        self.assertEqual(len(self.calls), 2)
        self.assertEqual(read_json(path)["restart_state"], "reported")
        self.assertFalse(Engine(self.e.data, monitor=False).restart_paths)
        with self.assertRaisesRegex(ValueError, "incomplete"):
            self.act("finish")

    def test_clock_rewinds_between_samples_without_observed_zero(self):
        path = self.begin_run()
        self.e.tick(sample(120), 5.3)
        self.assertNotIn("rally", self.e.recorder.active)
        self.e.recorder.close("app_closed")
        self.e.restart_paths[path] = 0
        self.e.sync_restarts()
        self.assertEqual(self.calls[-1], dict(self.body, op="restart", from_ms=5120, to_ms=120, observed_at=read_json(path)["ended_utc"]))

    def test_pause_resume_and_telemetry_loss_do_not_prove_restart(self):
        self.begin_run()
        self.e.tick(sample(5120), 10)
        self.assertTrue(self.e.recorder.candidate)
        self.e.tick(sample(5320), 10.2)
        self.e.tick(None, 10.4)
        self.e.sync_restarts()
        self.assertFalse(self.e.restart_paths)
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.act("race")["local"], "unverified")

    def test_minor_clock_correction_is_not_reported_as_a_restart(self):
        self.begin_run()
        self.e.tick(sample(5118), 5.3)
        self.e.recorder.close("app_closed")
        self.assertFalse(self.e.restart_paths)
        self.assertEqual(self.act("race")["local"], "unverified")

    def test_normal_practice_reset_and_app_exit_do_not_send_reports(self):
        self.e.tick(sample(0), 0)
        self.e.tick(sample(100), .1)
        self.e.tick(sample(0), .3)
        self.assertNotIn("restart_to_ms", read_json(self.e.recorder.path))
        self.begin_run()
        self.e.recorder.close("app_closed")
        self.e.sync_restarts()
        self.assertFalse(self.e.restart_paths)
        self.assertEqual(len(self.calls), 1)

    def test_finish_returning_to_zero_does_not_invalidate_saved_result(self):
        path = self.begin_run()
        self.e.tick(sample(0), 5.3)
        self.assertIn(path, self.e.restart_paths)
        self.e.report = {"source_sha256":"b", "results":[{"mode":"test", "stage_id":"WrcgTkSS1Full",
            "started_utc":"2026-01-01T10:00:00+00:00",
            "runs":[{"index":1, "car":"test_car", "raw_time_ms":5120, "penalty_ms":0, "official_time_ms":5120}]}]}
        self.e.reconcile()
        self.e.sync_restarts()
        self.assertEqual(self.act("race")["local"], "saved")
        self.assertFalse(self.e.restart_paths)
        self.assertFalse(any(c["op"] == "restart" for c in self.calls))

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
