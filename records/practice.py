"""One-PC rehearsal. No production championship writes or public uploads."""
from contextlib import contextmanager
import json
import os
import sqlite3
import uuid

from records.quick_drive import PracticeError, QuickDrive, require


def configured(engine):
    mode = os.environ.get("ACR_SPLITS_PRACTICE")
    if mode in ("organizer", "driver", "discord"):
        return Practice(engine, mode, QuickDrive(os.environ.get("ACR_QUICK_DRIVE", "")))
    return None


class Practice:
    def __init__(self, engine, mode, launcher):
        self.engine, self.mode, self.launcher = engine, mode, launcher
        self.path = engine.data / "practice.sqlite3"
        with self.transaction() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS rallies(
                    id TEXT PRIMARY KEY, title TEXT NOT NULL, route TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS entries(
                    rally TEXT, pilot TEXT, PRIMARY KEY(rally, pilot));
                CREATE TABLE IF NOT EXISTS starts(
                    rally TEXT, pilot TEXT, ss INTEGER, state TEXT NOT NULL,
                    ticket TEXT UNIQUE, request TEXT, trace TEXT UNIQUE,
                    result TEXT UNIQUE, raw INTEGER, penalty INTEGER, total INTEGER,
                    PRIMARY KEY(rally, pilot, ss));
                CREATE UNIQUE INDEX IF NOT EXISTS one_game ON starts((1))
                    WHERE state IN ('launching','ready','driving');
            """)
            # A restart cannot grant a fresh launch or attach a later drive.
            db.execute("UPDATE starts SET state='interrupted' WHERE state IN ('launching','ready')")

    @contextmanager
    def transaction(self):
        db = sqlite3.connect(self.path)
        db.row_factory = sqlite3.Row
        try:
            with db:
                db.execute("BEGIN IMMEDIATE")
                yield db
        finally:
            db.close()

    def pilot(self):
        account = self.engine.online.status()
        if self.mode != "discord" and not account.get("signed_in"):
            return "local-pilot"
        require(account.get("signed_in") and account.get("id") and account.get("name_chosen"), "login")
        return "discord-" + account["id"]

    def organizer(self):
        pilot = self.pilot()
        if self.mode == "driver":
            return False
        if pilot == "local-pilot":
            return self.mode == "organizer"
        return self.engine.online.championships()["organizer"] is True

    def publish(self, body, *, preview=False):
        pilot = self.pilot()
        require(self.organizer(), "forbidden")
        title, car, rows = body["title"], body["car"], body["stages"]
        require(isinstance(title, str) and 0 < len(title.strip()) <= 64)
        require(isinstance(rows, list) and 1 <= len(rows) <= 12)
        catalog = self.launcher.catalog()
        require(car in [c["id"] for c in catalog["cars"]])
        stages = {s["id"]: s for s in catalog["stages"]}
        route = []
        for row in rows:
            require(set(row) == {"stage", "time_of_day", "weather", "wetness_percent", "snow_percent"})
            stage = stages[row["stage"]]
            require(row["time_of_day"] in catalog["times"] and row["weather"] in stage["weather"])
            for field in ("wetness_percent", "snow_percent"):
                require(type(row[field]) is int and 0 <= row[field] <= 100)
            require(row["snow_percent"] == 0 or stage["snow"])
            require(row["wetness_percent"] >= catalog["minimum"].get(row["weather"], 0), "wetness")
            route.append(self.launcher.preview(dict(row, car=car)))
        require(pilot == self.pilot(), "login")
        if preview:
            return {"title": title.strip(), "stages": route}
        event = uuid.uuid4().hex
        with self.transaction() as db:
            db.execute("INSERT INTO rallies VALUES (?,?,?)", (event, title.strip(), json.dumps(route)))
        return {"event": event}

    def overview(self, event=None):
        pilot = self.pilot()
        with self.transaction() as db:
            events = []
            for r in db.execute("""SELECT r.*, e.pilot FROM rallies r LEFT JOIN entries e
                    ON e.rally=r.id AND e.pilot=? WHERE (? IS NULL OR r.id=?)
                    ORDER BY r.rowid DESC""", (pilot, event, event)):
                attempts = db.execute("""SELECT ss,state,raw,penalty,total,request IS NOT NULL AS park_confirmed FROM starts
                    WHERE rally=? AND pilot=? ORDER BY ss""", (r["id"], pilot))
                events.append({"id": r["id"], "title": r["title"], "stages": json.loads(r["route"]),
                               "joined": bool(r["pilot"]), "attempts": [
                                   dict(a, park_confirmed=bool(a["park_confirmed"])) for a in attempts]})
        return {"events": events, "local": pilot == "local-pilot"}

    def status(self, event):
        require(isinstance(event, str))
        matches = self.overview(event)["events"]
        require(matches, "unknown_event")
        item = matches[0]
        attempts = item["attempts"]
        finished = [a for a in attempts if a["state"] == "finished"]
        state = "available"
        if item["joined"]:
            if len(attempts) != len(finished):
                state = attempts[-1]["state"]
            else:
                state = "complete" if len(finished) == len(item["stages"]) else "joined"
        return dict(item, state=state, total_ms=sum(a["total"] for a in finished),
                    next_stage=len(finished) + 1 if state == "joined" else None)

    def join(self, event):
        require(isinstance(event, str))
        pilot = self.pilot()
        with self.transaction() as db:
            require(db.execute("SELECT 1 FROM rallies WHERE id=?", (event,)).fetchone())
            added = db.execute("INSERT OR IGNORE INTO entries VALUES (?,?)", (event, pilot))
            require(added.rowcount == 1, "joined")
        return {}

    def start(self, event, ss):
        pilot = self.pilot()
        require(isinstance(event, str) and type(ss) is int and ss >= 1)
        with self.transaction() as db:
            row = db.execute("""SELECT route FROM rallies JOIN entries ON entries.rally=rallies.id
                                WHERE rally=? AND pilot=?""", (event, pilot)).fetchone()
            require(row, "join_first")
            route = json.loads(row["route"])
            require(ss <= len(route), "locked")
            stage = route[ss - 1]

        # Only the frozen route supplies CLI arguments. Do slow checks outside the capture lock.
        self.launcher.check_closed()
        require(self.launcher.preview(stage) == stage, "mismatch")
        ticket = uuid.uuid4().hex
        with self.engine.lock, self.transaction() as db:
            require(self.pilot() == pilot, "login")
            require(self.engine.settings["auto_capture"] and self.engine.report is not None
                    and not self.engine.error and not self.engine.recorder.active, "capture")
            previous = db.execute("SELECT state FROM starts WHERE rally=? AND pilot=?", (event, pilot)).fetchall()
            require(len(previous) == ss - 1 and all(a["state"] == "finished" for a in previous), "locked")
            inserted = db.execute("""INSERT OR IGNORE INTO starts(rally,pilot,ss,state,ticket)
                                     VALUES (?,?,?,'launching',?)""", (event, pilot, ss, ticket))
            require(inserted.rowcount == 1, "busy")
        # Commit before Steam starts. Ambiguous launches always keep their one attempt.
        try:
            request = self.launcher.start(stage)
        except Exception:
            with self.transaction() as db:
                db.execute("UPDATE starts SET state='interrupted' WHERE ticket=?", (ticket,))
            raise PracticeError("interrupted") from None
        with self.transaction() as db:
            db.execute("UPDATE starts SET state='ready', request=? WHERE ticket=? AND state='launching'",
                       (request, ticket))
        return {}

    def retire(self, event, ss):
        """Release the game slot, never the spent attempt."""
        require(isinstance(event, str) and type(ss) is int)
        pilot = self.pilot()
        self.launcher.check_closed()
        with self.engine.lock, self.transaction() as db:
            require(not self.engine.recorder.active, "busy")
            changed = db.execute("""UPDATE starts SET state='interrupted'
                                    WHERE rally=? AND pilot=? AND ss=? AND state IN ('ready','driving')""",
                                 (event, pilot, ss))
            require(changed.rowcount == 1, "locked")
        return {}

    def bind(self, capture):
        """Bind only the first observed trace after service park confirmation."""
        with self.transaction() as db:
            row = db.execute("SELECT ticket FROM starts WHERE state='ready'").fetchone()
            if not row:
                return
            capture["practice_ticket"] = row["ticket"]
            # Match the actual saved stage first. Filtering on the scheduled ID
            # here could let a later run with an identical time replace a mismatch.
            db.execute("UPDATE starts SET state=?,trace=? WHERE ticket=?",
                       ("driving" if capture["start_observed"] else "interrupted",
                        capture["trace_file"], row["ticket"]))

    def finish(self, result):
        """Use the recorder's unique fresh result. Never infer a finish from a frozen clock."""
        proof = result["save_evidence"]
        with self.transaction() as db:
            row = db.execute("""SELECT s.*,r.route FROM starts s JOIN rallies r ON s.rally=r.id
                                WHERE ticket=? AND trace=?""", (result["practice_ticket"], result["trace_file"])).fetchone()
            if not row:
                return False
            if row["state"] == "finished":
                return row["result"] == proof["result_id"]
            stage = json.loads(row["route"])[row["ss"]-1]
            raw, penalty, total = (result[k] for k in ("raw_time_ms", "penalty_ms", "official_time_ms"))
            if not (row["state"] == "driving" and row["request"] and result["start_observed"]
                    and result["capture_status"] == "closed" and proof["mode"] == "DefaultFreePractice"
                    and proof["stage_game_id"] == stage["stage"] and proof["car_game_id"] == stage["car"]
                    and raw > 0 and penalty >= 0 and abs(total - raw - penalty) <= 1):
                db.execute("UPDATE starts SET state='interrupted' WHERE ticket=?", (row["ticket"],))
                return False
            updated = db.execute("""UPDATE OR IGNORE starts SET state='finished',result=?,raw=?,penalty=?,total=?
                                    WHERE ticket=?""", (proof["result_id"], raw, penalty, total, row["ticket"]))
            return updated.rowcount == 1

    def command(self, body):
        op = body.get("op")
        fields = {"overview": set(), "permissions": set(), "catalog": set(), "live": set(),
                  "create": {"title", "car", "stages"}, "join": {"event"}, "start": {"event", "ss"},
                  "retire": {"event", "ss"}, "preview": {"title", "car", "stages"}, "status": {"event"}}
        require(op in fields and set(body) == fields[op] | {"op"})
        if op == "overview":
            return self.overview()
        if op == "live":
            self.pilot()
            state = self.engine.state()
            sample = state["live"]
            return {"capture": state["status"], "auto_capture": state["auto_capture"],
                    "start_observed": state["start_observed"],
                    "telemetry": {k: sample[k] for k in ("clock_ms", "speed_kmh", "car", "track_label")}
                    if sample else None}
        if op == "permissions":
            return {"organizer": self.organizer()}
        if op == "catalog":
            require(self.organizer(), "forbidden")
            return self.launcher.catalog()
        if op == "status":
            return self.status(body["event"])
        if op in ("create", "preview"):
            return self.publish(body, preview=op == "preview")
        if op == "join":
            return self.join(body["event"])
        if op == "retire":
            return self.retire(body["event"], body["ss"])
        return self.start(body["event"], body["ss"])
