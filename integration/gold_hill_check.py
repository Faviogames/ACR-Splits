"""Run against an isolated local v3 preview. Never starts Steam or reads the live pilot profile."""
from pathlib import Path
from unittest.mock import patch, Mock
import json
import sys
import threading
import time
import uuid
from urllib.request import Request, urlopen
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from records.test_practice import PracticeTests
from records.quick_drive import QuickDrive, PracticeError
from records.practice import Practice

from integration.preview_driver import PORT

URL = f"http://127.0.0.1:{PORT}/api/weekends"
ROAD = "ContourLidar8c25e502748dFullForward"
CARS = ["SkodaFabiaRSRally2", "HyundaiI20NRally2"]


def call(driver, action, **fields):
    req = Request(URL, json.dumps(dict(fields, version=3, action=action)).encode(),
                  {"X-Preview-Driver": str(driver), "Content-Type": "application/json"})
    try:
        with urlopen(req, timeout=10) as res:
            return json.load(res)
    except HTTPError as err:
        raise ValueError(json.load(err)["error"]) from None


def run(exe):
    spec = json.loads((Path(__file__).resolve().parents[1]/"docs/examples/gold-hill.json").read_text("utf8"))
    spec.pop("car")
    spec.update(title="Gold Hill · Simulated timing", cars=CARS, capacity=3, approval=False, opens=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time()-3600)),
                closes=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time()+86400)))
    result = call(0, "publish", request=str(uuid.uuid4()), spec=spec)
    code, event = result["code"], result["event"]
    print("Test invitation", code)
    for driver in range(3):
        car = CARS[driver%2]
        call(driver, "enter", code=code, car=car, accepted=True)
        case = PracticeTests()
        case.setUp()
        try:
            engine, client = case.engine, case.rally
            online = engine.online
            online.session = dict(access_token="fixture", expires_at=time.time()+3600, user=dict(id=str(driver)))
            online.profile = dict(name_chosen=True, name="Fixture")
            online.key = "sb_publishable_fixture"
            drive = client.launcher = QuickDrive(exe)
            drive.check_closed = Mock()
            drive.check_steam = Mock()
            drive.weekend = Mock(return_value="c"*32)
            sent = []
            lost = set()
            def transport(url, data, headers):
                case.assertTrue(url.endswith("/rpc/acr_weekend_v3"))
                payload = dict(data["payload"])
                payload.pop("version")
                reply = call(driver, **payload)
                if payload["action"] in ("reserve", "dnf") and payload["action"] not in lost:
                    lost.add(payload["action"])
                    raise OSError("lost acknowledgment")
                if payload["action"] == "finish":
                    sent.append(reply["receipt"])
                    if len(sent) == 1:
                        raise OSError("lost reply")
                return reply

            def feed(ms, now):
                engine.tick(dict(clock_ms=ms, car=car, player="Fixture", track_label=ROAD,
                                 distance_m=ms/100, xyz_m=[0, 0, 0], speed_kmh=30), now)

            with patch("records.online.request_json", transport):
                case.assertIn(event, [x["id"] for x in client.command({"op":"invited_events"})["events"]])
                enter = dict(op="enter_invitation", event=event)
                before = client.overview()
                check = dict(op="check_invitation", event=event)
                report = client.command(check)
                case.assertTrue(report["ready"])
                case.assertEqual(len(report["roads"]), 1)
                catalog = drive.catalog()
                for change in (dict(stages=[]), dict(cars=[]), dict(adapter=False)):
                    with patch.object(drive, "catalog", return_value={**catalog, **change}):
                        report = client.command(check)
                        case.assertFalse(report["ready"])
                        if "stages" in change:
                            case.assertFalse(report["roads"][0]["installed"])
                            with case.assertRaisesRegex(PracticeError, "no_stages"):
                                client.command(enter)
                case.assertEqual(client.overview(), before)
                entry = client.command(enter)["event"]
                case.assertFalse(call(driver, "detail", code=code)["mine"]["started"])
                if driver == 0:
                    drive.check_steam.side_effect = PracticeError("steam")
                    with case.assertRaisesRegex(PracticeError, "steam"):
                        client.start(entry, 1, weekend=True)
                    case.assertFalse(call(driver, "detail", code=code)["mine"]["started"])
                    drive.check_steam.side_effect = None
                    call(driver, "enter", code=code, car=CARS[1], accepted=True)
                    with case.assertRaisesRegex(PracticeError, "refresh_entry"):
                        client.start(entry, 1, weekend=True)
                    case.assertEqual(client.command(enter)["event"], entry)
                    call(driver, "enter", code=code, car=car, accepted=True)
                    case.assertEqual(client.command(enter)["event"], entry)
                with case.assertRaisesRegex(PracticeError, "server"):
                    client.command(dict(op="weekend", event=entry))
                drive.weekend.assert_not_called()
                case.assertTrue(call(driver, "detail", code=code)["mine"]["started"])
                client.command(dict(op="weekend", event=entry))
                route = drive.weekend.call_args.args[0]
                case.assertEqual([s["car"] for s in route], [car,car])
                case.assertEqual([s["start_clock"] for s in route], ["08:05","15:45"])
                with case.assertRaises(PracticeError):
                    client.start(entry, 1, weekend=True)
                drive.weekend.assert_called_once()
                if driver==2:
                    for k,ms in enumerate([0,200,3500,0]):
                        feed(ms,k)
                    case.assertTrue(engine.restart_paths)
                    for path in engine.restart_paths:
                        engine.restart_paths[path]=0
                    engine.sync_restarts()
                    client.sync_incidents()
                    client.sync_incidents()
                    case.assertEqual(client.status(entry)["state"],"interrupted")
                    case.assertEqual(call(driver,"detail",code=code)["mine"]["incident"],"restart")
                    print("Restart invalidated locally and reported")
                    continue
                for index,raw in enumerate([6000+driver*200,7900+driver*200],1):
                    case.baseline()
                    for k,ms in enumerate([0,200,raw]):
                        feed(ms,10*index+k)
                    engine.tick(None,10*index+3)
                    penalty=1000 if index==2 else 0
                    record=dict(index=index,car=car,raw_time_ms=raw,penalty_ms=penalty,official_time_ms=raw+penalty)
                    row=dict(stage_id=ROAD,mode="DefaultRally",started_utc="2026-12-21T00:00:00Z",runs=[record])
                    engine.report=dict(source_sha256=str(index),results=engine.report["results"]+[row])
                    with patch.object(threading.Thread, "start", threading.Thread.run):
                        engine.reconcile()
                    if index==1:
                        case.assertFalse(client.status(entry)["attempts"][0]["receipt"])
                        client.retry_results()
                        case.assertEqual(sent[0],sent[1])
                case.assertEqual(client.status(entry)["state"],"complete")
                case.assertEqual(client.status(entry)["total_ms"],14900+driver*400)
                case.assertEqual(client.standings(entry)["standings"],call(0,"detail",code=code)["standings"])
                print("PASS",car,client.status(entry)["total_ms"])
        finally:
            case.doCleanups()
    assert [x["total_ms"] for x in call(0,"detail",code=code)["standings"]]==[14900,15300]


if __name__=="__main__":
    run(sys.argv[1])
