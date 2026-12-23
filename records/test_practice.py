"""Local rehearsal tests. No Steam, real profile, service calls or uploads."""
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

from records.app import Engine, write_json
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

    def preview(self, stage):
        return dict(stage, build="2" if self.changed else "1", stage_name=stage["stage"],
                    car_name="Test car", world="Road", start_clock="08:05")

    def check_closed(self):
        pass

    def start(self, stage):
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

    def baseline(self):
        self.engine.report_path = self.data/"save-reports"/(self.engine.report["source_sha256"]+".json")
        write_json(self.engine.report_path, self.engine.report)

    def finish(self, stage="GoldHill", car="TestCar", mode="DefaultFreePractice", observed=True):
        engine = self.engine
        self.baseline()
        for clock in ([0, 200, 6000] if observed else [6000]):
            engine.tick(dict(clock_ms=clock, car="TestCar", player="Demo", track_label="Course"), clock/1000)
        engine.tick(None, 7)
        index = len(engine.report["results"])+1
        run = dict(index=index, car=car, raw_time_ms=6000, penalty_ms=1000, official_time_ms=7000)
        result = dict(stage_id=stage, mode=mode, started_utc="2026-12-21T00:00:00Z", runs=[run])
        engine.report = dict(source_sha256=str(index), results=engine.report["results"]+[result])
        engine.reconcile()
        engine.reconcile()

    def attempts(self):
        return self.rally.overview()["events"][0]["attempts"]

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
        park["detail"] = park["detail"].replace("08:05", "12:00")
        with self.assertRaisesRegex(PracticeError, "mismatch"):
            launcher.start(stage)
