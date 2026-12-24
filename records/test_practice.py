"""Local rehearsal tests. No Steam, real profile, service calls or uploads."""
import json
import os
import threading
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

from records import rally_cli
from records.app import AppServer, Engine, write_json
from records.practice import Practice
from records.quick_drive import PracticeError, QuickDrive


class FakeDrive:
    def __init__(self):
        self.launches = []
        self.changed = False
        self.failure = False

    def catalog(self):
        return dict(cars=[{"id": "TestCar"}], stages=[
            dict(id=stage, weather=["clear", "lightrain"], snow=True)
            for stage in ("GoldHill", "ElHabal")],
            times=["morning", "evening"], minimum={"lightrain": 20})

    def preview(self, stage, *, continuous=False, weekend=False):
        return dict(stage, build="2" if self.changed else "1", stage_name=stage["stage"],
                    car_name="Test car", world="Road", start_clock="08:05")

    def check_closed(self):
        pass

    def at_park(self, request):
        return request == "1"*32

    def start(self, stage, *, continuous=False, previous=None):
        self.previous = previous
        self.launches.append(stage)
        if self.failure:
            raise OSError()
        return "1"*32


class PracticeTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.data = Path(directory.name)
        env = patch.dict(os.environ, ACR_SPLITS_PRACTICE="")
        env.start()
        self.addCleanup(env.stop)
        self.engine = Engine(self.data, monitor=False)
        self.drive = FakeDrive()
        self.rally = self.engine.practice = Practice(self.engine, "organizer", self.drive)
        self.plan = dict(op="create", title="Winter", car="TestCar", stages=[
            dict(stage="GoldHill", time_of_day="morning", weather="clear", wetness_percent=0, snow_percent=0),
            dict(stage="ElHabal", time_of_day="evening", weather="lightrain", wetness_percent=50, snow_percent=0)])
        self.event = self.rally.command(self.plan)["event"]
        self.engine.report = dict(source_sha256="empty", results=[])
        (self.data/"save-reports").mkdir()
        self.baseline()

    def test_directory_guest_and_explicit_entry(self):
        self.rally.mode = "installed"
        command = self.rally.command
        online = self.engine.online
        code = "63ace520-4a55-4858-9dc7-1d75e6192ea8"
        online.public_weekend = Mock(return_value={"version": 3, "events": [], "catalog": {}})
        self.assertEqual(command(dict(op="directory")), {"events": []})
        online.public_weekend.assert_called_once_with("list")
        online.public_weekend.return_value = dict(cars={}, stages=[], grid=["private"])
        self.assertNotIn("grid", command(dict(op="invitation", code=code)))
        online.weekend = Mock(return_value={"event": "abc"})
        entry = dict(op="register", account="a", code=code, car="TestCar", accepted=True)
        with self.assertRaisesRegex(PracticeError, "login"):
            command(entry)
        online.status = Mock(return_value=dict(id="a", name_chosen=True, signed_in=True))
        for change in (dict(accepted=1), dict(accepted=False), dict(account="b"), dict(car=""),
                       dict(extra=True), dict(code="https://invalid.example")):
            with self.assertRaises((PracticeError, ValueError)):
                command(dict(entry, **change))
        online.weekend.assert_not_called()
        self.assertTrue(command(entry)["registered"])
        online.weekend.assert_called_once_with("discord-a", None, "enter", version=3,
                                                code=code, car="TestCar", accepted=True)
        self.assertFalse(self.rally.active_start())
        self.assertEqual(self.drive.launches, [])

    def test_installed_rallies_ignore_external_paths_and_preserve_scheduled_mode(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, ACR_SPLITS_PRACTICE="installed"):
            engine = Engine(Path(folder), monitor=False)
            client = engine.practice
            self.assertTrue(engine.state()["installed_rallies"])
            self.assertFalse(client.command(dict(op="permissions"))["launcher"])
            with self.assertRaisesRegex(PracticeError, "login"):
                client.command(dict(op="overview"))
            with self.assertRaisesRegex(PracticeError, "forbidden"):
                client.command(self.plan)
            launcher = Path(folder) / "Quick Drive.exe"
            launcher.touch()
            (Path(folder) / "quick-drive.txt").write_text(str(launcher), encoding="utf8")
            with patch.dict(os.environ, ACR_QUICK_DRIVE=str(launcher)):
                self.assertFalse(client.command(dict(op="permissions"))["launcher"])
                self.assertEqual(client.launcher.exe, Path(__file__).resolve().parents[1] / "rally/RallyHost.exe")
                with self.assertRaisesRegex(PracticeError, "launcher"):
                    client.launcher.catalog()
            self.assertFalse(client.active_start())
            engine.race_ticket = ({}, float("inf"))
            with self.assertRaisesRegex(PracticeError, "busy"):
                client.command(dict(op="weekend", event="test"))

    def baseline(self):
        self.engine.report_path = self.data/"save-reports"/(self.engine.report["source_sha256"]+".json")
        write_json(self.engine.report_path, self.engine.report)

    def finish(self, stage="GoldHill", car="TestCar", mode="DefaultFreePractice", observed=True):
        engine = self.engine
        self.baseline()
        for clock in ([0, 200, 6000] if observed else [6000]):
            engine.tick(dict(clock_ms=clock, car="TestCar", player="Demo", track_label="Course",
                             distance_m=clock/100, xyz_m=[0, 0, 0], speed_kmh=30), clock/1000)
        engine.tick(None, 7)
        index = len(engine.report["results"])+1
        run = dict(index=index, car=car, raw_time_ms=6000, penalty_ms=1000, official_time_ms=7000)
        result = dict(stage_id=stage, mode=mode, started_utc="2026-12-21T00:00:00Z", runs=[run])
        engine.report = dict(source_sha256=str(index), results=engine.report["results"]+[result])
        engine.reconcile()
        engine.reconcile()

    def attempts(self):
        return self.rally.overview()["events"][0]["attempts"]

    def immediate_finish(self, *args, **kwargs):
        with patch.object(threading.Thread, "start", threading.Thread.run):
            self.finish(*args, **kwargs)

    def test_continuation_only_after_verified_finish(self):
        self.rally.join(self.event)
        self.rally.command(dict(op="start_auto", event=self.event, ss=1))
        self.immediate_finish()
        self.assertEqual(self.drive.previous, "1"*32)
        self.assertEqual(self.drive.launches[1]["weather"], "lightrain")
        self.immediate_finish("ElHabal")
        self.assertEqual(self.rally.status(self.event)["state"], "complete")
        self.assertEqual(len(self.drive.launches), 2)

    def native_event(self):
        roads = ["ContourLidar8c25e502748dFullForward", "ContourLidar83d59aac2cc7FullForward"]
        catalog = self.drive.catalog()
        for item, road in zip(catalog["stages"], roads):
            item["id"] = road
        self.drive.catalog = lambda: catalog
        self.drive.weekend = Mock(return_value="a"*32)
        rows = [dict(self.plan["stages"][i%2], stage=road) for i, road in enumerate(roads + roads[:1])]
        event = self.rally.command(dict(self.plan, stages=rows))["event"]
        self.rally.join(event)
        return event, roads

    def test_native_calendar_one_launch_and_three_ordered_captures(self):
        event, roads = self.native_event()
        cmd = dict(op="weekend", event=event)
        self.rally.command(cmd)
        for index, road in enumerate(roads + roads[:1]):
            self.immediate_finish(road, mode="DefaultRally")
            status = self.rally.status(event)
            self.assertEqual(status["total_ms"], (index+1)*7000)
            self.assertTrue(status["weekend"])
            self.assertIsNone(status["next_stage"])
        self.assertEqual(status["state"], "complete")
        self.assertEqual([a["park_confirmed"] for a in status["attempts"]], [True,False,False])
        with self.assertRaises(PracticeError):
            self.rally.command(cmd)
        self.drive.weekend.assert_called_once_with(status["stages"])
        self.assertFalse(self.drive.launches)

    def test_native_rechecks_route_and_rejects_wrong_game_mode(self):
        event, roads = self.native_event()
        cmd = dict(op="weekend", event=event)
        with self.assertRaises(PracticeError):
            self.rally.command(dict(cmd, ss=2))
        self.drive.changed = True
        with self.assertRaisesRegex(PracticeError, "mismatch"):
            self.rally.command(cmd)
        self.drive.weekend.assert_not_called()
        self.drive.changed = False
        self.rally.command(cmd)
        self.immediate_finish(roads[0], mode="DefaultFreePractice")
        self.assertEqual(self.rally.status(event)["state"], "interrupted")

    def test_stale_park_spends_no_second_start(self):
        self.drive.at_park = lambda _: False
        self.rally.join(self.event)
        self.rally.start(self.event, 1, continuous=True)
        self.immediate_finish()
        self.assertEqual(self.rally.status(self.event)["transition"], "paused")
        self.assertEqual(self.rally.status(self.event)["next_stage"], 2)

    def test_online_separate_receipts_recovery_and_pilot(self):
        remote = "10000000-0000-0000-0000-000000000000"
        stages = self.rally.status(self.event)["stages"]
        requests = []
        def server(pilot, event, action, **body):
            self.assertEqual((pilot, event), ("discord-one", remote))
            requests.append((action, body))
            if action == "route":
                return dict(event=event, title="Championship", stages=stages)
            if action == "reserve":
                if len(requests) == 2:
                    raise ValueError("offline")
                self.assertEqual(body["stage"], stages[body["ss"]-1])
                return dict(event=event, ss=body["ss"], ticket=body["ticket"])
            self.assertEqual(action, "finish")
            self.assertEqual(len(body["run"]["points"]), 2)
            self.assertNotIn("trace_file", body["run"])
            return dict(event=event, ss=body["ss"], ticket=body["ticket"], total_ms=7000,
                        result_hash=body["run"]["result_hash"] if len(requests) > 4 else "wrong",
                        receipt="f"*32)

        self.engine.online = Mock()
        self.engine.online.status.return_value = dict(signed_in=True, id="one", name_chosen=True)
        self.engine.online.rally.side_effect = server
        self.rally.mode = "driver"
        event = self.rally.enter_online(remote)["event"]
        with self.assertRaisesRegex(PracticeError, "server"):
            self.rally.start(event, 1)
        self.assertEqual(self.drive.launches, [])
        self.rally.start(event, 1, continuous=True)
        self.assertEqual(requests[1], requests[2])
        self.immediate_finish()
        self.assertEqual(self.rally.status(event)["state"], "pending")
        with self.assertRaisesRegex(PracticeError, "locked"):
            self.rally.start(event, 2)
        self.rally = self.engine.practice = Practice(self.engine, "driver", self.drive)
        self.engine.online.status.return_value["id"] = "two"
        with self.assertRaises(PracticeError):
            self.rally.sync(event)
        with self.assertRaises(PracticeError):
            self.rally.join(event)
        self.engine.online.status.return_value["id"] = "one"
        self.assertEqual(self.rally.sync(event)["next_stage"], 2)
        self.assertEqual(requests[3], requests[4])
        self.rally.start(event, 2)
        self.immediate_finish("ElHabal")
        self.assertEqual(self.rally.status(event)["state"], "complete")
        self.assertEqual(self.rally.enter_online(remote)["event"], event)
        self.engine.online.publish.assert_not_called()

    def test_agent_rehearsal_over_http(self):
        # Actual client, HTTP handler, capture and ledger. Only Steam and game data are simulated.
        server = AppServer(("127.0.0.1", 0), self.engine)
        self.addCleanup(server.server_close)
        thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.01})
        thread.start()
        self.addCleanup(thread.join)
        self.addCleanup(server.shutdown)
        runtime = self.data / "ACRSplits/RallyPractice/runtime.json"
        runtime.parent.mkdir(parents=True)
        write_json(runtime, dict(origin=server.origin, token=server.token))
        plan = self.data / "plan.json"
        first, second = self.plan["stages"]
        plan.write_text(json.dumps(dict(title="Repeated road", car="TestCar",
                                        stages=[first, dict(second, stage="GoldHill")])), encoding="utf-8")
        call = rally_cli.run
        with patch.dict(os.environ, LOCALAPPDATA=str(self.data)):
            self.assertTrue(call(["permissions"])["organizer"])
            self.assertIsNone(call(["live"])["telemetry"])
            self.assertEqual(len(call(["preview", str(plan)])["stages"]), 2)
            self.assertEqual(len(call(["overview"])["events"]), 1)
            event = call(["create", str(plan)])["event"]
            self.assertEqual(call(["status", event])["state"], "available")
            self.assertEqual(call(["join", event])["next_stage"], 1)
            with self.assertRaisesRegex(ValueError, "locked"):
                call(["start", event, "--stage", "2"])
            for ss in (1, 2):
                start = call(["start", event, "--stage", str(ss)])
                self.assertTrue(start["attempts"][-1]["park_confirmed"])
                self.assertIsNone(start["next_stage"])
                with self.assertRaisesRegex(ValueError, "timeout"):
                    call(["wait", event, "--timeout", "0"])
                self.finish()
                status = call(["wait", event])
                self.assertEqual(status["total_ms"], 7000 * ss)
                self.assertEqual(status["next_stage"], 2 if ss == 1 else None)
            self.assertEqual(status["state"], "complete")
            self.assertEqual([s["weather"] for s in self.drive.launches], ["clear", "lightrain"])
            with self.assertRaisesRegex(ValueError, "locked"):
                call(["start", event, "--stage", "1"])
            self.rally.mode = "driver"
            with self.assertRaisesRegex(ValueError, "forbidden"):
                call(["preview", str(plan)])
            write_json(runtime, dict(origin="http://127.0.0.1:80@example.com", token=server.token))
            with self.assertRaisesRegex(ValueError, "invalid_runtime"):
                call(["overview"])

    def test_organizer_only_and_no_start_overrides(self):
        driver = Practice(self.engine, "driver", self.drive)
        self.assertFalse(driver.organizer())
        for cmd in [self.plan, {"op": "catalog"}, dict(self.plan, role="organizer"),
                    dict(op="start", event=self.event, ss=1, weather="clear")]:
            with self.assertRaises(PracticeError):
                driver.command(cmd)
        self.assertEqual(driver.overview()["events"][0]["stages"][1]["weather"], "lightrain")
        with self.assertRaises(PracticeError):
            driver.start(self.event, 1)
        driver.join(self.event)
        driver.start(self.event, 1)
        self.assertEqual(self.drive.launches[0]["time_of_day"], "morning")

    def test_discord_permissions_use_service_identity(self):
        mode = Practice(self.engine, "discord", self.drive)
        self.engine.online = Mock()
        self.engine.online.status.return_value = {"signed_in": False}
        with self.assertRaisesRegex(PracticeError, "login"):
            mode.join(self.event)
        self.engine.online.status.return_value = dict(signed_in=True, id="one", name_chosen=True)
        self.engine.online.championships.return_value = {"organizer": False}
        with self.assertRaisesRegex(PracticeError, "forbidden"):
            mode.command(self.plan)
        mode.join(self.event)
        self.engine.online.status.return_value = dict(signed_in=True, id="two", name_chosen=True)
        self.assertFalse(mode.overview()["events"][0]["joined"])
        self.engine.online.championships.return_value = {"organizer": True}
        self.assertTrue(mode.command(self.plan)["event"])

    def test_frozen_sequence_reopen_completion_and_no_public_upload(self):
        self.rally.join(self.event)
        with self.assertRaises(PracticeError):
            self.rally.start(self.event, 2)
        self.rally.start(self.event, 1)
        with self.assertRaises(PracticeError):
            self.rally.start(self.event, 1)
        self.finish()
        self.assertEqual(self.attempts()[0]["total"], 7000)
        self.rally = self.engine.practice = Practice(self.engine, "organizer", self.drive)
        self.rally.start(self.event, 2)
        self.assertEqual(self.drive.launches[1]["wetness_percent"], 50)
        self.finish("ElHabal")
        self.assertEqual([a["total"] for a in self.attempts()], [7000, 7000])
        self.assertEqual(self.engine.items, [])
        for ss in (1, 2, 3):
            with self.assertRaises(PracticeError):
                self.rally.start(self.event, ss)
        with self.assertRaises(PracticeError):
            self.rally.join(self.event)
        self.assertEqual(len(self.drive.launches), 2)

    def test_invalid_conditions_and_preflight_do_not_spend_attempt(self):
        self.plan["stages"][1]["wetness_percent"] = 0
        with self.assertRaisesRegex(PracticeError, "wetness"):
            self.rally.command(self.plan)
        self.rally.join(self.event)
        self.drive.changed = True
        with self.assertRaisesRegex(PracticeError, "mismatch"):
            self.rally.start(self.event, 1)
        self.assertFalse(self.attempts())

    def test_launch_failure_spends_attempt(self):
        self.rally.join(self.event)
        self.drive.failure = True
        with self.assertRaisesRegex(PracticeError, "interrupted"):
            self.rally.start(self.event, 1)
        self.assertEqual(self.attempts()[0]["state"], "interrupted")
        with self.assertRaisesRegex(PracticeError, "locked"):
            self.rally.start(self.event, 1)

    def test_wrong_stage_and_subsequent_capture_do_not_score(self):
        self.rally.join(self.event)
        self.rally.start(self.event, 1)
        self.finish("ElHabal")
        self.finish()
        self.assertIsNone(self.attempts()[0]["total"])
        self.assertEqual(self.attempts()[0]["state"], "interrupted")
        with self.assertRaises(PracticeError):
            self.rally.start(self.event, 1)

    def test_retire_releases_game_but_cannot_reopen_entry(self):
        self.rally.join(self.event)
        self.rally.start(self.event, 1)
        self.rally.retire(self.event, 1)
        with self.assertRaises(PracticeError):
            self.rally.start(self.event, 1)

    def test_wrong_mode_does_not_score(self):
        self.rally.join(self.event)
        self.rally.start(self.event, 1)
        self.finish(mode="DefaultTimeAttack")
        self.assertIsNone(self.attempts()[0]["total"])

    def test_wrong_car_does_not_score(self):
        self.rally.join(self.event)
        self.rally.start(self.event, 1)
        self.finish(car="Wrong")
        self.assertIsNone(self.attempts()[0]["total"])

    def test_incomplete_capture_cannot_be_replaced(self):
        self.rally.join(self.event)
        self.rally.start(self.event, 1)
        self.finish(observed=False)
        self.assertEqual(self.attempts()[0]["state"], "interrupted")
        self.finish()
        self.assertIsNone(self.attempts()[0]["total"])

    def test_quick_drive_confirmation_covers_all_settings(self):
        launcher = QuickDrive("unused")
        stage = self.rally.overview()["events"][0]["stages"][0]
        park = dict(state="park", id="1"*32, detail="Service park confirmed GoldHill TestCar hotlap Road "
                    "morning 08:05 clear wetness=0% snow=0%")
        launcher.call = Mock(return_value=park)
        self.assertEqual(launcher.start(stage), "1"*32)
        confirmed = park["detail"]
        for expected, different in (("GoldHill", "ElHabal"), ("TestCar", "OtherCar"),
                                    ("morning", "night"), ("08:05", "12:00"),
                                    ("clear", "lightrain"), ("wetness=0%", "wetness=50%"),
                                    ("snow=0%", "snow=20%")):
            with self.subTest(field=expected), self.assertRaisesRegex(PracticeError, "mismatch"):
                park["detail"] = confirmed.replace(expected, different)
                launcher.start(stage)
