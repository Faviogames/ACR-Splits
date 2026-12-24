"""Local client for the running ACR Splits practice build. No game or DB access."""
import argparse
from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path
import re
import sys
import time


def request(body):
    path = Path(os.environ["LOCALAPPDATA"]) / "ACRSplits/RallyPractice/runtime.json"
    if not path.is_file():
        raise ValueError("open_practice_app")
    session = json.loads(path.read_text(encoding="utf-8"))
    origin = session["origin"]
    match = re.fullmatch(r"http://127\.0\.0\.1:([0-9]{1,5})", origin)
    if not match or not 0 < int(match[1]) <= 65535:
        raise ValueError("invalid_runtime")
    # No proxies, redirects, token arguments or arbitrary URL overrides.
    conn = HTTPConnection("127.0.0.1", int(match[1]), timeout=600)
    try:
        conn.request("POST", "/api/practice", json.dumps(body).encode(), {
            "X-App-Token": session["token"], "Origin": origin, "Content-Type": "application/json"})
        response = conn.getresponse()
        data = json.loads(response.read())
        if response.status != 200:
            raise ValueError(data.get("error", "request_failed"))
        return data
    finally:
        conn.close()


def run(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="op", required=True)
    for op in ("permissions", "catalog", "overview", "live", "website", "native_events", "invited_events"):
        commands.add_parser(op)
    publish = commands.add_parser("publish_native")
    publish.add_argument("event", help="local rally id")
    publish.add_argument("championship", help="existing single-car championship UUID")
    publish.add_argument("--confirm", required=True, action="store_true", help="permanently attach this calendar")
    for op in ("preview", "create"):
        commands.add_parser(op).add_argument("file", type=Path, help="rally JSON file")
    for op in ("status", "join", "start", "retire", "wait", "enter_online", "sync", "weekend", "enter_native", "enter_invitation", "check_invitation", "standings"):
        sub = commands.add_parser(op)
        sub.add_argument("event")
        if op in ("start", "retire"):
            sub.add_argument("--stage", type=int, required=True, dest="ss")
        if op == "start":
            sub.add_argument("--continuous", action="store_true", help="load subsequent stages from service park")
        if op == "weekend":
            sub.add_argument("--confirm", required=True, action="store_true", help="reserve and launch a full Contour Rally Weekend")
        if op in ("enter_native", "enter_invitation"):
            sub.add_argument("--confirm", required=True, action="store_true",
                             help="share saved stage times and result IDs with the private event")
        if op == "enter_online":
            sub.add_argument("--confirm", required=True, action="store_true",
                             help="share verified times and route samples with ACR Splits")
        if op == "retire":
            sub.add_argument("--confirm", required=True, action="store_true", help="permanently end this entry")
        if op == "wait":
            sub.add_argument("--timeout", type=int, default=120, help="seconds to wait for a result or next action")
    args = vars(parser.parse_args(argv))
    if "file" in args:
        plan = json.loads(args.pop("file").read_text(encoding="utf-8-sig"))
        if not isinstance(plan, dict) or set(plan) != {"title", "car", "stages"}:
            raise ValueError("invalid_plan")
        args.update(plan)
    if args.pop("continuous", False):
        args["op"] = "start_auto"
    args.pop("confirm", None)
    if args["op"] == "wait":
        deadline = time.monotonic() + args.pop("timeout")
        args["op"] = "status"
        while True:
            result = request(args)
            if result["state"] == "interrupted":
                raise ValueError("interrupted")
            if result["state"] not in ("ready", "launching", "driving") and result["transition"] != "waiting":
                return result
            if time.monotonic() >= deadline:
                raise ValueError("timeout")
            time.sleep(1)
    result = request(args)
    if args["op"] in ("start", "start_auto", "join", "retire", "weekend"):
        return request({"op": "status", "event": args["event"]})
    return result


def main():
    try:
        print(json.dumps(run(sys.argv[1:])))
    except (OSError, KeyError, TypeError, ValueError, HTTPException) as exc:
        message = str(exc) if type(exc) is ValueError else "check_practice_app_and_input"
        print(json.dumps({"error": message}), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
