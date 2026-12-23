"""Run the actual practice ledger and SQL with synthetic saves and no external service."""
import json
from pathlib import Path
import subprocess
import sys
import time
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from records.online import SUPABASE
from records.test_practice import PracticeTests, Practice, PracticeError


def exercise(db, case):
    def call(payload):
        db.stdin.write(json.dumps(payload) + "\n")
        db.stdin.flush()
        reply = json.loads(db.stdout.readline())
        case.assertNotIn("error", reply, payload)
        return reply

    local, roads = case.native_event()
    stages = case.rally.status(local)["stages"]
    info = json.loads(db.stdout.readline())
    remote, pilot = info["event"], info["pilot"]
    call({"seed": stages})
    online = case.engine.online
    online.key = "sb_publishable_fixture"
    online.session = dict(access_token="fixture", expires_at=time.time()+3600, user=dict(id=pilot))
    online.profile = dict(name_chosen=True, name="First")
    online.championships = lambda: dict(organizer=True)
    reserves, sent = [], []
    offline = False

    def transport(url, data, headers):
        nonlocal offline
        case.assertEqual(url, SUPABASE + "/rest/v1/rpc/acr_weekend_v2")
        case.assertEqual(headers, {"apikey": online.key, "Authorization": "Bearer fixture"})
        case.assertEqual(list(data), ["payload"])
        if offline:
            raise OSError()
        payload = data["payload"]
        reply = call(payload)
        if payload["action"] == "reserve":
            reserves.append(payload["tickets"])
            if len(reserves) == 1:
                raise ValueError("lost reply")
        if payload["action"] == "finish":
            case.assertEqual(set(payload["run"]), {"result_hash", "raw_time_ms", "penalty_ms",
                                                   "stage_id", "car_id", "mode", "start_observed"})
            sent.append((payload["ss"], reply["receipt"]))
            if len(sent) == 1:
                offline = True
                raise OSError("lost reply")
        return reply

    def cmd(op, **kwargs):
        return case.rally.command(dict(op=op, **kwargs))

    with patch("records.online.request_json", transport):
        case.assertTrue(cmd("publish_native", event=local, championship=remote)["published"])
        case.rally.mode = "driver"
        with case.assertRaises(PracticeError):
            cmd("publish_native", event=local, championship=remote)
        case.assertEqual(cmd("native_events")["events"][0]["id"], remote)
        entry = cmd("enter_native", event=remote)["event"]
        with case.assertRaises(PracticeError):
            cmd("start", event=entry, ss=1)
        with case.assertRaisesRegex(PracticeError, "server"):
            cmd("weekend", event=entry)
        case.drive.weekend.assert_not_called()
        case.assertEqual(cmd("status", event=entry)["state"], "joined")
        cmd("weekend", event=entry)
        case.assertEqual(reserves[0], reserves[1])
        for road in roads + roads[:1]:
            case.immediate_finish(road, mode="DefaultRally")
        case.assertTrue(offline)
        case.assertEqual(cmd("status", event=entry)["state"], "pending")
        case.rally = case.engine.practice = Practice(case.engine, "driver", case.drive)
        offline = False
        online.session["user"]["id"] = "different"
        with case.assertRaises(PracticeError):
            cmd("sync", event=entry)
        online.session["user"]["id"] = pilot
        case.assertEqual(cmd("standings", event=entry)["standings"], [])
        for _ in range(2):
            case.assertEqual(cmd("sync", event=entry)["state"], "complete")
        case.assertEqual([ss for ss, _ in sent], [1, 1, 2, 3])
        case.assertEqual(sent[0], sent[1])
        board = cmd("standings", event=entry)["standings"]
        case.assertEqual([(r["place"], r["total_ms"]) for r in board], [(1, 21000)])
        with case.assertRaises(PracticeError):
            cmd("weekend", event=entry)
        case.drive.weekend.assert_called_once_with(stages)
        print("PASS launcher to PostgreSQL, lost reservation and receipt, offline progression, restart, standings")


if __name__ == "__main__":
    fixture = PracticeTests()
    with subprocess.Popen(["node", "integration/test-native.mjs", sys.argv[1] if len(sys.argv)>1
                           else "@electric-sql/pglite", "--pipe"], cwd=ROOT, text=True, encoding="utf-8",
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)) as process:
        try:
            fixture.setUp()
            exercise(process, fixture)
        finally:
            process.stdin.close()
            fixture.doCleanups()
