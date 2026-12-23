"""Local rehearsals and explicitly enrolled ACR Splits championship starts."""
from contextlib import contextmanager
import json
import os
import re
import sqlite3
import threading
import uuid

from records.online import publication_payload
from records.quick_drive import PracticeError, QuickDrive, require


def configured(engine):
    mode = os.environ.get("ACR_SPLITS_PRACTICE")
    if mode in ("organizer", "driver", "discord"):
        return Practice(engine, mode, QuickDrive(os.environ.get("ACR_QUICK_DRIVE", "")))
    return None


class Practice:
    def __init__(self, engine, mode, launcher):
        self.engine, self.mode, self.launcher = engine, mode, launcher
        self.continuous_ticket = None
        self.travel = None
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
                CREATE TABLE IF NOT EXISTS weekends(
                    rally TEXT, pilot TEXT, PRIMARY KEY(rally,pilot));
                CREATE TABLE IF NOT EXISTS linked(
                    rally TEXT PRIMARY KEY, championship TEXT, pilot TEXT, UNIQUE(championship,pilot));
                CREATE TABLE IF NOT EXISTS bookings(
                    rally TEXT, ss INTEGER, ticket TEXT UNIQUE, receipt TEXT, PRIMARY KEY(rally,ss));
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
        route = self.validate(title, car, rows)
        require(pilot == self.pilot(), "login")
        if preview:
            return {"title": title.strip(), "stages": route}
        event = uuid.uuid4().hex
        with self.transaction() as db:
            db.execute("INSERT INTO rallies VALUES (?,?,?)", (event, title.strip(), json.dumps(route)))
        return {"event": event}

    def validate(self, title, car, rows):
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
        return route

    def remote(self, pilot, event, action, **data):
        require(pilot != "local-pilot" and pilot == self.pilot(), "login")
        try:
            answer = self.engine.online.rally(pilot, event, action, **data)
        except (OSError, ValueError):
            raise PracticeError("server") from None
        require(isinstance(answer, dict) and answer.get("event") == event, "server")
        return answer

    def enter_online(self, championship):
        require(isinstance(championship, str) and str(uuid.UUID(championship)) == championship)
        pilot = self.pilot()
        data = self.remote(pilot, championship, "route")
        stages = data["stages"]
        keys = ("stage", "time_of_day", "weather", "wetness_percent", "snow_percent")
        require(isinstance(stages, list) and 1 <= len(stages) <= 12)
        route = self.validate(data["title"], stages[0]["car"], [{k: s[k] for k in keys} for s in stages])
        require(route == stages, "mismatch")
        require(pilot == self.pilot(), "login")
        with self.transaction() as db:
            row = db.execute("""SELECT r.id,r.route FROM rallies r JOIN linked l ON l.rally=r.id
                                WHERE championship=? AND pilot=?""", (championship, pilot)).fetchone()
            if row:
                require(json.loads(row["route"]) == route, "mismatch")
                return {"event": row["id"]}
            event = uuid.uuid4().hex
            db.execute("INSERT INTO rallies VALUES (?,?,?)", (event, data["title"], json.dumps(route)))
            db.execute("INSERT INTO linked VALUES (?,?,?)", (event, championship, pilot))
            db.execute("INSERT INTO entries VALUES (?,?)", (event, pilot))
        return {"event": event}

    def overview(self, event=None):
        pilot = self.pilot()
        with self.transaction() as db:
            events = []
            for r in db.execute("""SELECT r.*, e.pilot, l.championship FROM rallies r
                    LEFT JOIN linked l ON l.rally=r.id LEFT JOIN entries e ON e.rally=r.id AND e.pilot=?
                    WHERE (l.rally IS NULL OR l.pilot=?) AND (? IS NULL OR r.id=?)
                    ORDER BY r.rowid DESC""", (pilot, pilot, event, event)):
                native = bool(db.execute("SELECT 1 FROM weekends WHERE rally=? AND pilot=?",
                                         (r["id"], pilot)).fetchone())
                attempts = db.execute("""SELECT s.ss,state,raw,penalty,total,receipt,
                    request IS NOT NULL AS park_confirmed FROM starts s LEFT JOIN bookings b ON b.ticket=s.ticket
                    WHERE s.rally=? AND pilot=? ORDER BY s.ss""", (r["id"], pilot))
                travel = self.travel
                events.append({"championship": r["championship"],
                               "transition": travel[2] if travel and travel[:2] == (r["id"], pilot) else None,
                               "weekend": native,
                               "id": r["id"], "title": r["title"], "stages": json.loads(r["route"]),
                               "joined": bool(r["pilot"]), "attempts": [
                                   dict(a, park_confirmed=bool(a["park_confirmed"]) and (not native or a["ss"] == 1))
                                   for a in attempts]})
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
        if item["championship"] and any(not a["receipt"] for a in finished):
            state = "pending"
        return dict(item, state=state, total_ms=sum(a["total"] for a in finished),
                    next_stage=len(finished) + 1 if state == "joined" else None)

    def join(self, event):
        require(isinstance(event, str))
        pilot = self.pilot()
        with self.transaction() as db:
            require(db.execute("SELECT 1 FROM rallies WHERE id=? AND id NOT IN (SELECT rally FROM linked)", (event,)).fetchone())
            added = db.execute("INSERT OR IGNORE INTO entries VALUES (?,?)", (event, pilot))
            require(added.rowcount == 1, "joined")
        return {}

    def start(self, event, ss, *, continuous=False, parent=None, weekend=False):
        pilot = self.pilot()
        if parent:
            require(pilot == parent["pilot"] and event == parent["rally"] and ss == parent["ss"] + 1, "login")
        require(isinstance(event, str) and type(ss) is int and ss >= 1)
        with self.transaction() as db:
            row = db.execute("""SELECT route FROM rallies JOIN entries ON entries.rally=rallies.id
                                WHERE rally=? AND pilot=?""", (event, pilot)).fetchone()
            require(row, "join_first")
            route = json.loads(row["route"])
            require(ss <= len(route), "locked")
            stage = route[ss - 1]
            link = db.execute("SELECT * FROM linked WHERE rally=?", (event,)).fetchone()
            if link:
                require(link["pilot"] == pilot, "login")
                require(db.execute("SELECT count(*) FROM bookings WHERE rally=? AND receipt IS NOT NULL",
                                   (event,)).fetchone()[0] == ss - 1, "locked")

            if weekend:
                require(not link and pilot == "local-pilot" and ss == 1 and not continuous and not parent
                        and 2 <= len(route) <= 12 and all(
                            re.fullmatch(r"ContourLidar[a-f0-9]{12}FullForward", s["stage"])
                            and s["car"] == stage["car"] for s in route), "locked")
                require(not db.execute("SELECT 1 FROM starts WHERE rally=? AND pilot=?", (event, pilot)).fetchone(), "locked")
        # Only the frozen route supplies CLI arguments. Do slow checks outside the capture lock.
        if not parent:
            self.launcher.check_closed()
        if weekend:
            for spec in route:
                require(self.launcher.preview(spec, weekend=True) == spec, "mismatch")
        else:
            preview = self.launcher.preview(stage, continuous=True) if continuous else self.launcher.preview(stage)
            require(preview == stage, "mismatch")
        if parent:
            require(self.launcher.at_park(parent["request"]), "park_lost")
        ticket = uuid.uuid4().hex
        with self.engine.lock, self.transaction() as db:
            require(self.pilot() == pilot and not self.engine.stop.is_set(), "login")
            require(self.engine.settings["auto_capture"] and self.engine.report is not None
                    and not self.engine.error and not self.engine.recorder.active, "capture")
            previous = db.execute("SELECT state FROM starts WHERE rally=? AND pilot=?", (event, pilot)).fetchall()
            require(len(previous) == ss - 1 and all(a["state"] == "finished" for a in previous), "locked")
            if link:
                db.execute("INSERT OR IGNORE INTO bookings(rally,ss,ticket) VALUES (?,?,?)", (event, ss, ticket))
                ticket = db.execute("SELECT ticket FROM bookings WHERE rally=? AND ss=?", (event, ss)).fetchone()[0]
            inserted = db.execute("""INSERT OR IGNORE INTO starts(rally,pilot,ss,state,ticket)
                                     VALUES (?,?,?,'launching',?)""", (event, pilot, ss, ticket))
            require(inserted.rowcount == 1, "busy")
            if weekend:
                db.execute("INSERT INTO weekends VALUES (?,?)", (event, pilot))
            self.travel = None
            self.continuous_ticket = ticket if continuous and ss < len(route) else None
        if link:
            # A lost reservation reply is safe to retry with the same ticket. No launch yet.
            try:
                reply = self.remote(pilot, link["championship"], "reserve", ss=ss, ticket=ticket, stage=stage)
                require(reply.get("ticket") == ticket and reply.get("ss") == ss, "server")
                require(self.pilot() == pilot and not self.engine.stop.is_set(), "login")
            except Exception:
                with self.transaction() as db:
                    db.execute("DELETE FROM starts WHERE ticket=? AND state='launching'", (ticket,))
                if parent:
                    self.travel = (event, pilot, "paused")
                raise
        # Commit before Steam starts. Ambiguous launches always keep their one attempt.
        try:
            if weekend:
                request = self.launcher.weekend(route)
            elif continuous:
                request = self.launcher.start(stage, continuous=True, previous=parent["request"] if parent else None)
            else:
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
            row = db.execute("""SELECT ticket, w.rally AS weekend FROM starts s
                                LEFT JOIN weekends w ON w.rally=s.rally AND w.pilot=s.pilot
                                WHERE state='ready'""").fetchone()
            if not row:
                return
            capture["practice_ticket"] = row["ticket"]
            if row["weekend"]:
                capture["native_weekend"] = True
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
            route = json.loads(row["route"])
            stage = route[row["ss"]-1]
            raw, penalty, total = (result[k] for k in ("raw_time_ms", "penalty_ms", "official_time_ms"))
            weekend = db.execute("SELECT 1 FROM weekends WHERE rally=? AND pilot=?",
                                 (row["rally"], row["pilot"])).fetchone()
            expected = "DefaultRally" if weekend else "DefaultFreePractice"
            if not (row["state"] == "driving" and row["request"] and result["start_observed"]
                    and result["capture_status"] == "closed" and proof["mode"] == expected
                    and proof["stage_game_id"] == stage["stage"] and proof["car_game_id"] == stage["car"]
                    and raw > 0 and penalty >= 0 and abs(total - raw - penalty) <= 1):
                db.execute("UPDATE starts SET state='interrupted' WHERE ticket=?", (row["ticket"],))
                return False
            updated = db.execute("""UPDATE OR IGNORE starts SET state='finished',result=?,raw=?,penalty=?,total=?
                                    WHERE ticket=?""", (proof["result_id"], raw, penalty, total, row["ticket"]))
            accepted = updated.rowcount == 1
            if accepted and weekend and row["ss"] < len(route):
                # ACR owns Next Stage. Arm the next capture without launching Steam or claiming another park.
                db.execute("""INSERT INTO starts(rally,pilot,ss,state,ticket,request)
                              VALUES (?,?,?,'ready',?,?)""",
                           (row["rally"], row["pilot"], row["ss"]+1, uuid.uuid4().hex, row["request"]))
        return accepted

    def saved(self, ticket):
        """The capture is on disk. No network calls on the recorder thread."""
        with self.transaction() as db:
            row = db.execute("""SELECT s.*,l.championship FROM starts s LEFT JOIN linked l ON s.rally=l.rally
                                WHERE s.ticket=? AND s.state='finished'""", (ticket,)).fetchone()
        auto = self.continuous_ticket == ticket
        if auto:
            self.continuous_ticket = None
            self.travel = (row["rally"], row["pilot"], "waiting")
        if auto or row["championship"]:
            threading.Thread(target=self.advance, args=(dict(row), auto), daemon=True).start()

    def sync(self, event):
        pilot = self.pilot()
        with self.transaction() as db:
            row = db.execute("""SELECT s.*,l.championship FROM starts s JOIN linked l ON s.rally=l.rally
                JOIN bookings b ON b.ticket=s.ticket WHERE s.pilot=? AND s.rally=? AND s.state='finished'
                AND b.receipt IS NULL""", (pilot, event)).fetchone()
        if row:
            folder = self.engine.data / "captures"
            path = (folder / row["trace"]).with_suffix(".json")
            require(path.resolve().parent == folder.resolve(), "mismatch")
            run = publication_payload(path)
            require((run["result_hash"], run["raw_time_ms"], run["penalty_ms"]) ==
                    (row["result"], row["raw"], row["penalty"]), "mismatch")
            answer = self.remote(pilot, row["championship"], "finish", ticket=row["ticket"], ss=row["ss"],
                                 run=run, total_ms=row["total"])
            receipt = answer.get("receipt")
            require(answer.get("ticket") == row["ticket"] and answer.get("ss") == row["ss"]
                    and answer.get("result_hash") == row["result"] and answer.get("total_ms") == row["total"]
                    and isinstance(receipt, str) and re.fullmatch("[0-9a-f]{32}", receipt), "server")
            with self.transaction() as db:
                db.execute("UPDATE bookings SET receipt=? WHERE ticket=?", (receipt, row["ticket"]))
        return self.status(event)

    def advance(self, parent, auto):
        # Slow validation and travel must never hold the telemetry recorder lock.
        try:
            if parent["championship"]:
                require(self.pilot() == parent["pilot"], "login")
                self.sync(parent["rally"])
            if not auto:
                return
            self.start(parent["rally"], parent["ss"] + 1, continuous=True, parent=parent)
        except Exception:
            with self.engine.lock:
                if self.travel == (parent["rally"], parent["pilot"], "waiting"):
                    self.travel = (parent["rally"], parent["pilot"], "paused")

    def command(self, body):
        op = body.get("op")
        fields = {"weekend": {"event"}, "website": set(), "enter_online": {"event"}, "sync": {"event"},
                  "overview": set(), "permissions": set(), "catalog": set(), "live": set(),
                  "create": {"title", "car", "stages"}, "join": {"event"}, "start": {"event", "ss"},
                  "start_auto": {"event", "ss"}, "retire": {"event", "ss"}, "preview": {"title", "car", "stages"}, "status": {"event"}}
        require(op in fields and set(body) == fields[op] | {"op"})
        if op == "weekend":
            return self.start(body["event"], 1, weekend=True)
        if op == "website":
            try:
                return self.engine.online.scoring()
            except (ValueError, OSError):
                raise PracticeError("server") from None
        if op == "enter_online":
            return self.enter_online(body["event"])
        if op == "sync":
            return self.sync(body["event"])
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
        return self.start(body["event"], body["ss"], continuous=op == "start_auto")
