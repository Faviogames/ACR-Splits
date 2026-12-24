"""Local rehearsal with a real Quick Drive and an isolated database. Never bundled."""
from http.client import HTTPConnection
import argparse
import json
import os
from pathlib import Path
import sys
import threading
import webbrowser

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from records.app import Engine, AppServer, Handler, write_json
from records.practice import Practice
from records.quick_drive import QuickDrive


PORT = int(os.environ.get("SPLITS_PREVIEW_PORT", "4318"))
if not 1024 <= PORT <= 65535:
    raise ValueError("Invalid preview port")


class Preview:
    def __init__(self, driver):
        self.driver = driver
        self.lock = threading.RLock()

    def status(self):
        return dict(signed_in=True, name_chosen=True, id="preview-"+str(self.driver),
                    name="LOCAL · "+["Host", "Driver", "Steward"][self.driver])

    account = status

    def championships(self):
        return dict(organizer=False, events=[])

    def weekend(self, pilot, event, action, *, version=2, **data):
        if pilot != "discord-"+self.status()["id"]:
            raise ValueError("login")
        if version == 2 and action == "list":
            return dict(version=2, events=[])
        if version != 3:
            raise ValueError("unsupported")
        conn = HTTPConnection("127.0.0.1", PORT, timeout=10)
        try:
            body = dict(data, version=3, event=event, action=action)
            conn.request("POST", "/api/weekends", json.dumps(body).encode(),
                         {"Content-Type":"application/json", "X-Preview-Driver":str(self.driver)})
            r = conn.getresponse()
            reply = json.loads(r.read())
            if r.status != 200:
                raise ValueError(reply.get("error", "offline"))
            return reply
        finally:
            conn.close()


class PreviewHandler(Handler):
    def do_GET(self):
        if self.path.startswith(("/api/","/auth/")) and self.path not in (
                "/api/state", "/api/account", "/api/championships"):
            return self.send(404, {})
        return super().do_GET()

    def do_POST(self):
        if self.path not in ("/api/practice","/api/auto","/api/language","/api/sync","/api/shutdown","/api/window-closed"):
            return self.send(404, {})
        return super().do_POST()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("launcher",type=Path)
    parser.add_argument("--driver",choices=(0,1,2),type=int,default=0)
    parser.add_argument("--open",action="store_true")
    parser.add_argument("--installed",action="store_true",help="Rehearse the standard Windows client mode")
    args=parser.parse_args()
    data=Path(os.environ["LOCALAPPDATA"])/"ACRSplits"/("WeekendPreview"+str(args.driver))
    if PORT != 4318:
        data = data.with_name(f"{data.name}-{PORT}")
    # Keep a Windows file lock for the lifetime of this profile, even on a hard exit.
    import msvcrt
    data.mkdir(parents=True, exist_ok=True)
    guard = (data/"preview.lock").open("a+b")
    msvcrt.locking(guard.fileno(), msvcrt.LK_NBLCK, 1)
    os.environ.pop("ACR_SPLITS_PRACTICE",None)
    engine=Engine(data)
    engine.online=Preview(args.driver)
    if args.installed:
        (data/"quick-drive.txt").write_text(str(args.launcher.resolve()),encoding="utf8")
    engine.practice=Practice(engine,"installed" if args.installed else "driver",QuickDrive(args.launcher.resolve()))
    server=AppServer(("127.0.0.1",0),engine)
    server.RequestHandlerClass=PreviewHandler
    runtime=data/"runtime.json"
    write_json(runtime,{"origin":server.origin,"token":server.token})
    engine.start()
    try:
        if args.open:
            webbrowser.open(server.origin+"/#"+server.token)
        server.timeout=.5
        while not engine.stop.is_set():
            server.handle_request()
    finally:
        engine.stop.set()
        if engine.thread:
            engine.thread.join(timeout=5)
        server.server_close()
        runtime.unlink(missing_ok=True)
        guard.close()


if __name__ == "__main__":
    main()
