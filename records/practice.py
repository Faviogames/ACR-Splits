"""Local rehearsals and explicitly enrolled ACR Splits championship starts."""
from contextlib import contextmanager
import json
import os
import re
import sqlite3
import time
from pathlib import Path
import threading
from datetime import datetime, timezone
import uuid

from records.online import publication_payload
from records.quick_drive import PracticeError, QuickDrive, RallyLauncher, require


def configured(engine):
    mode = os.environ.get("ACR_SPLITS_PRACTICE")
    if mode == "installed":
        return Practice(engine, mode, RallyLauncher())
    if mode in ("organizer", "driver", "discord"):
        return Practice(engine, mode, QuickDrive(os.environ.get("ACR_QUICK_DRIVE", "")))
    return None


class Practice:
    def __init__(self, engine, mode, launcher):
        self.engine, self.mode, self.launcher = engine, mode, launcher
        self.upload_lock = threading.Lock()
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
                CREATE TABLE IF NOT EXISTS invitations(
                    rally TEXT PRIMARY KEY, opens TEXT, closes TEXT);
                CREATE TABLE IF NOT EXISTS incidents(
                    ticket TEXT PRIMARY KEY, reason TEXT, delivered INTEGER DEFAULT 0);
                CREATE TABLE IF NOT EXISTS native_links(rally TEXT PRIMARY KEY);
                CREATE TABLE IF NOT EXISTS linked(
                    rally TEXT PRIMARY KEY, championship TEXT, pilot TEXT, UNIQUE(championship,pilot));
                CREATE TABLE IF NOT EXISTS bookings(
                    rally TEXT, ss INTEGER, ticket TEXT UNIQUE, receipt TEXT, PRIMARY KEY(rally,ss));
                CREATE UNIQUE INDEX IF NOT EXISTS one_game ON starts((1))
                    WHERE state IN ('launching','ready','driving');
            """)
            # A restart cannot grant a fresh launch or attach a later drive.
            db.execute("UPDATE starts SET state='interrupted' WHERE state IN ('launching','ready')")

    def active_start(self):
        with self.transaction() as db:
            return bool(db.execute("SELECT 1 FROM starts WHERE state IN ('launching','ready','driving')").fetchone())

    def invitation(self, pilot, event):
        with self.transaction() as db:
            return bool(db.execute("""SELECT 1 FROM invitations JOIN linked USING(rally)
                                       WHERE championship=? AND pilot=?""", (event, pilot)).fetchone())

    def directory(self, op, body):
        """Browse as a guest. Only an explicit signed-in registration can write."""
        online = self.engine.online
        account = online.status()
        pilot = self.pilot() if account.get("name_chosen") else None
        action = {"directory": "list", "invitation": "detail", "register": "enter"}[op]
        fields = {}
        if action != "list":
            code = body["code"]
            require(isinstance(code, str) and str(uuid.UUID(code)) == code)
            fields["code"] = code
        if action == "enter":
            require(pilot and pilot == "discord-" + str(body["account"]), "login")
            require(body["accepted"] is True)
            require(isinstance(body["car"], str) and re.fullmatch(r"[a-zA-Z0-9_]{1,80}", body["car"]))
            fields.update(car=body["car"], accepted=True)
        try:
            data = (online.weekend(pilot, None, action, version=3, **fields) if pilot
                    else online.public_weekend(action, **fields))
        except (ValueError, OSError):
            raise PracticeError("server") from None
        require(not pilot or pilot == self.pilot(), "login")
        require(isinstance(data, dict), "server")
        if action == "list":
            require(data.get("version") == 3 and isinstance(data.get("events"), list), "server")
            return {"events": data["events"]}
        if action == "detail":
            require(isinstance(data.get("cars"), dict) and isinstance(data.get("stages"), list), "server")
            return {k: data.get(k) for k in ("event", "title", "opens", "closes", "cars", "stages",
                                            "mine", "taken", "capacity", "approval", "notes", "standings")}
        return {"registered": True}

    def invited_events(self):
        pilot = self.pilot()
        data = self.remote(pilot, None, "list", native=3)
        require(data.get("version") == 3 and isinstance(data.get("events"), list), "server")
        require(self.pilot() == pilot, "login")
        return {"events": [dict(item, version=3) for item in data["events"]
                           if item["status"] == "approved"]}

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
        if self.mode not in ("discord", "installed") and not account.get("signed_in"):
            return "local-pilot"
        require(account.get("signed_in") and account.get("id") and account.get("name_chosen"), "login")
        return "discord-" + account["id"]

    def organizer(self):
        pilot = self.pilot()
        if self.mode in ("driver", "installed"):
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

    def validate(self, title, car, rows, *, weekend=False, installed=None):
        require(isinstance(title, str) and 0 < len(title.strip()) <= 64)
        require(isinstance(rows, list) and 1 <= len(rows) <= 12)
        catalog = installed or self.launcher.catalog()
        require(car in [c["id"] for c in catalog["cars"]])
        stages = {s["id"]: s for s in catalog["stages"]}
        route = []
        for row in rows:
            require(set(row) == {"stage", "time_of_day", "weather", "wetness_percent", "snow_percent"})
            require(row["stage"] in stages, "no_stages")
            stage = stages[row["stage"]]
            require(row["time_of_day"] in catalog["times"] and row["weather"] in stage["weather"])
            for field in ("wetness_percent", "snow_percent"):
                require(type(row[field]) is int and 0 <= row[field] <= 100)
            require(row["snow_percent"] == 0 or stage["snow"])
            require(row["wetness_percent"] >= catalog["minimum"].get(row["weather"], 0), "wetness")
            selection = dict(row, car=car)
            route.append(self.launcher.preview(selection, weekend=True) if weekend else self.launcher.preview(selection))
        return route

    def remote(self, pilot, event, action, *, native=False, **data):
        require(pilot != "local-pilot" and pilot == self.pilot(), "login")
        try:
            send = self.engine.online.weekend if native else self.engine.online.rally
            if native and (native == 3 or (event and self.invitation(pilot, event))):
                data["version"] = 3
                if action == "finish":
                    data["run"]["restart_count"] = 0
            answer = send(pilot, event, action, **data)
        except (OSError, ValueError):
            raise PracticeError("server") from None
        require(isinstance(answer, dict) and answer.get("event") == event, "server")
        return answer

    def publish_native(self, event, championship):
        pilot = self.pilot()
        require(pilot != "local-pilot" and self.organizer(), "forbidden")
        require(isinstance(championship, str) and str(uuid.UUID(championship)) == championship)
        item = self.status(event)
        stages = item["stages"]
        require(not item["championship"] and len(stages) >= 2, "locked")
        for stage in stages:
            require(re.fullmatch("ContourLidar[a-f0-9]{12}FullForward", stage["stage"]), "mismatch")
            fields = ("car", "stage", "time_of_day", "weather", "wetness_percent", "snow_percent")
            require(self.launcher.preview({k: stage[k] for k in fields}, weekend=True) == stage, "mismatch")
        answer = self.remote(pilot, championship, "publish", native=True, stages=stages)
        require(answer.get("published") is True, "server")
        return answer

    def native_events(self):
        pilot = self.pilot()
        data = self.remote(pilot, None, "list", native=True)
        require(data.get("version") == 2 and isinstance(data.get("events"), list), "server")
        require(self.pilot() == pilot, "login")
        return data

    def standings(self, event):
        pilot = self.pilot()
        with self.transaction() as db:
            link = db.execute("""SELECT championship FROM linked JOIN native_links USING(rally)
                                 WHERE rally=? AND pilot=?""", (event, pilot)).fetchone()
        require(link, "locked")
        board = self.remote(pilot, link["championship"], "standings", native=True)
        require(board.get("provisional") is True and isinstance(board.get("standings"), list), "server")
        require(self.pilot() == pilot, "login")
        return board

    def check_invitation(self, championship):
        """Read-only. Never create a local start or send a reservation."""
        require(isinstance(championship, str) and str(uuid.UUID(championship)) == championship)
        pilot = self.pilot()
        data = self.remote(pilot, championship, "route", native=3)
        stages = data["stages"]
        require(isinstance(stages, list) and 2 <= len(stages) <= 12)
        require(not data.get("started"), "locked")
        installed = self.launcher.catalog(allow_empty=True)
        ids = {s["id"] for s in installed["stages"]}
        roads = {s["stage"]: s["stage_name"] for s in stages}
        car = stages[0]["car"]
        report = dict(car=stages[0]["car_name"], car_ready=car in {c["id"] for c in installed["cars"]},
                      adapter=installed["adapter"], setup=installed.get("setup"),
                      build=stages[0]["build"], ready=False,
                      roads=[dict(id=k, name=v, installed=k in ids) for k, v in roads.items()])
        if report["adapter"] and report["car_ready"] and roads.keys() <= ids:
            keys = ("stage", "time_of_day", "weather", "wetness_percent", "snow_percent")
            rows = [{k: s[k] for k in keys} for s in stages]
            try:
                route = self.validate(data["title"], car, rows, weekend=True, installed=installed)
                require(route == stages, "mismatch")
                report["ready"] = True
            except PracticeError as exc:
                report["error"] = str(exc)
        require(self.pilot() == pilot, "login")
        return report

    def enter_online(self, championship, *, native=False):
        require(isinstance(championship, str) and str(uuid.UUID(championship)) == championship)
        pilot = self.pilot()
        data = self.remote(pilot, championship, "route", native=native)
        stages = data["stages"]
        keys = ("stage", "time_of_day", "weather", "wetness_percent", "snow_percent")
        require(isinstance(stages, list) and 1 <= len(stages) <= 12)
        title = data["title"]
        require(isinstance(title, str) and 0 < len(title.strip()) <= (72 if native else 64))
        if native == 3:
            with self.transaction() as db:
                local = db.execute("""SELECT rally FROM linked JOIN invitations USING(rally)
                                     WHERE championship=? AND pilot=?""", (championship, pilot)).fetchone()
            if data.get("started"):
                require(local, "locked")
                return {"event": local["rally"]}
            installed = self.launcher.catalog()
            require(all(s["stage"] in {r["id"] for r in installed["stages"]} for s in stages), "no_stages")
            require(stages[0]["car"] in {c["id"] for c in installed["cars"]}, "mismatch")
        route = self.validate(title.strip()[:64], stages[0]["car"], [{k: s[k] for k in keys} for s in stages],
                              weekend=native == 3, installed=installed if native == 3 else None)
        require(route == stages and (not native or len(route) >= 2), "mismatch")
        require(pilot == self.pilot(), "login")
        with self.transaction() as db:
            row = db.execute("""SELECT r.id,r.route FROM rallies r JOIN linked l ON l.rally=r.id
                                WHERE championship=? AND pilot=?""", (championship, pilot)).fetchone()
            if row:
                existing = db.execute("SELECT 1 FROM native_links WHERE rally=?", (row["id"],)).fetchone()
                require(bool(existing) == bool(native), "mismatch")
                if native == 3:
                    require(local, "mismatch")
                    if json.loads(row["route"]) != route:
                        require(not db.execute("SELECT 1 FROM starts WHERE rally=?", (row["id"],)).fetchone(), "locked")
                        db.execute("UPDATE rallies SET route=? WHERE id=?", (json.dumps(route), row["id"]))
                else:
                    require(json.loads(row["route"]) == route, "mismatch")
                return {"event": row["id"]}
            event = uuid.uuid4().hex
            db.execute("INSERT INTO rallies VALUES (?,?,?)", (event, data["title"], json.dumps(route)))
            if native == 3:
                db.execute("INSERT INTO invitations VALUES (?,?,?)", (event, data["starts_at"], data["closes_at"]))
            db.execute("INSERT INTO linked VALUES (?,?,?)", (event, championship, pilot))
            if native:
                db.execute("INSERT INTO native_links VALUES (?)", (event,))
            db.execute("INSERT INTO entries VALUES (?,?)", (event, pilot))
        return {"event": event}

    def overview(self, event=None):
        pilot = self.pilot()
        with self.transaction() as db:
            events = []
            for r in db.execute("""SELECT r.*, e.pilot, l.championship, i.opens, i.closes, n.rally AS native_link FROM rallies r
                    LEFT JOIN invitations i ON i.rally=r.id LEFT JOIN native_links n ON n.rally=r.id
                    LEFT JOIN linked l ON l.rally=r.id LEFT JOIN entries e ON e.rally=r.id AND e.pilot=?
                    WHERE (l.rally IS NULL OR l.pilot=?) AND (? IS NULL OR r.id=?)
                    ORDER BY r.rowid DESC""", (pilot, pilot, event, event)):
                native = bool(db.execute("SELECT 1 FROM weekends WHERE rally=? AND pilot=?",
                                         (r["id"], pilot)).fetchone())
                attempts = db.execute("""SELECT s.ss,state,raw,penalty,total,receipt,
                    request IS NOT NULL AS park_confirmed FROM starts s LEFT JOIN bookings b ON b.ticket=s.ticket
                    WHERE s.rally=? AND pilot=? ORDER BY s.ss""", (r["id"], pilot))
                travel = self.travel
                events.append({"opens": r["opens"], "closes": r["closes"], "championship": r["championship"], "native_online": bool(r["native_link"]),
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
        if item["championship"] and state in ("complete", "joined") and any(not a["receipt"] for a in finished):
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
            native_link = db.execute("SELECT 1 FROM native_links WHERE rally=?", (event,)).fetchone()
            if link:
                require(bool(native_link) == weekend, "locked")
                require(link["pilot"] == pilot, "login")
                require(db.execute("SELECT count(*) FROM bookings WHERE rally=? AND receipt IS NOT NULL",
                                   (event,)).fetchone()[0] == ss - 1, "locked")

            if weekend:
                require((native_link or (not link and pilot == "local-pilot")) and ss == 1 and not continuous and not parent
                        and 2 <= len(route) <= 12 and all(
                            re.fullmatch(r"ContourLidar[a-f0-9]{12}FullForward", s["stage"])
                            and s["car"] == stage["car"] for s in route), "locked")
                require(not db.execute("SELECT 1 FROM starts WHERE rally=? AND pilot=?", (event, pilot)).fetchone(), "locked")
        if link and native_link and self.invitation(pilot, link["championship"]):
            self.launcher.check_steam()
            latest = self.remote(pilot, link["championship"], "route", native=3)
            require(latest["stages"] == route, "refresh_entry")
            now = datetime.now(timezone.utc)
            require(not latest.get("incident") and datetime.fromisoformat(latest["starts_at"]) <= now
                    < datetime.fromisoformat(latest["closes_at"]), "window")
            if latest.get("started"):
                # Only a reservation whose acknowledgment was lost has no local start but durable tickets.
                with self.transaction() as db:
                    require(db.execute("SELECT 1 FROM bookings WHERE rally=?", (event,)).fetchone(), "locked")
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
            # The desktop can refresh a changed car while the launcher is checking the route.
            if native_link:
                current = db.execute("SELECT route FROM rallies WHERE id=?", (event,)).fetchone()
                require(current and json.loads(current["route"]) == route, "refresh_entry")
            previous = db.execute("SELECT state FROM starts WHERE rally=? AND pilot=?", (event, pilot)).fetchall()
            require(len(previous) == ss - 1 and all(a["state"] == "finished" for a in previous), "locked")
            if link:
                db.execute("INSERT OR IGNORE INTO bookings(rally,ss,ticket) VALUES (?,?,?)", (event, ss, ticket))
                ticket = db.execute("SELECT ticket FROM bookings WHERE rally=? AND ss=?", (event, ss)).fetchone()[0]
                if native_link:
                    for i in range(2, len(route)+1):
                        db.execute("INSERT OR IGNORE INTO bookings(rally,ss,ticket) VALUES (?,?,?)",
                                   (event, i, uuid.uuid4().hex))
                    tickets = [r[0] for r in db.execute("SELECT ticket FROM bookings WHERE rally=? ORDER BY ss", (event,))]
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
                if native_link:
                    reply = self.remote(pilot, link["championship"], "reserve", native=True, tickets=tickets, stages=route)
                    require(reply.get("tickets") == tickets, "server")
                else:
                    reply = self.remote(pilot, link["championship"], "reserve", ss=ss, ticket=ticket, stage=stage)
                    require(reply.get("ticket") == ticket and reply.get("ss") == ss, "server")
                require(self.pilot() == pilot and not self.engine.stop.is_set(), "login")
            except Exception:
                with self.transaction() as db:
                    db.execute("DELETE FROM starts WHERE ticket=? AND state='launching'", (ticket,))
                    if native_link:
                        db.execute("DELETE FROM weekends WHERE rally=? AND pilot=?", (event, pilot))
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
            db.execute("""INSERT OR IGNORE INTO incidents(ticket,reason)
                       SELECT ticket,'retired' FROM starts JOIN invitations USING(rally)
                       WHERE rally=? AND ss=?""", (event, ss))
        return {}

    def mark_restart(self, ticket):
        # Called only after a grace interval for a new official save.
        with self.transaction() as db:
            db.execute("""INSERT OR IGNORE INTO incidents(ticket,reason)
                       SELECT ticket,'restart' FROM starts JOIN invitations USING(rally)
                       WHERE ticket=? AND state='driving'""", (ticket,))
            db.execute("""UPDATE starts SET state='interrupted' WHERE ticket=? AND state='driving'
                       AND ticket IN (SELECT ticket FROM incidents)""", (ticket,))

    def sync_incidents(self):
        # Never contact the service from the telemetry thread. Retry across network loss and app restarts.
        with self.transaction() as db:
            db.execute("""INSERT OR IGNORE INTO incidents(ticket,reason)
                       SELECT ticket,'interrupted' FROM starts JOIN invitations USING(rally)
                       WHERE state='interrupted'""")
            pending = db.execute("""SELECT i.ticket,reason,s.pilot,s.ss,l.championship FROM incidents i
                JOIN starts s ON s.ticket=i.ticket JOIN linked l ON l.rally=s.rally
                WHERE delivered=0""").fetchall()
        for r in pending:
            if self.pilot() != r["pilot"]:
                continue
            try:
                data = self.remote(r["pilot"], r["championship"], "dnf", native=3,
                                   ss=r["ss"], ticket=r["ticket"], reason=r["reason"])
                require(data.get("incident") == r["reason"], "server")
            except PracticeError:
                continue
            with self.transaction() as db:
                db.execute("UPDATE incidents SET delivered=1 WHERE ticket=?", (r["ticket"],))

    def retry_results(self):
        with self.transaction() as db:
            pending = db.execute("""SELECT DISTINCT s.rally,s.pilot FROM starts s
                JOIN invitations i ON s.rally=i.rally JOIN bookings b ON b.ticket=s.ticket
                WHERE s.state='finished' AND b.receipt IS NULL AND julianday(i.closes)>julianday('now')
                AND NOT EXISTS (SELECT 1 FROM incidents d JOIN bookings k ON k.ticket=d.ticket
                                WHERE k.rally=s.rally AND k.ss<=s.ss)""").fetchall()
        for row in pending:
            if self.engine.stop.is_set():
                return
            if row["pilot"] == self.pilot():
                try:
                    self.sync(row["rally"])
                except PracticeError:
                    continue

    def bind(self, capture):
        """Bind only the first observed trace after service park confirmation."""
        with self.transaction() as db:
            row = db.execute("""SELECT ticket, w.rally AS weekend FROM starts s
                                LEFT JOIN weekends w ON w.rally=s.rally AND w.pilot=s.pilot
                                WHERE state='ready'""").fetchone()
            if not row:
                # A new timed trace while the previous one is still unverified
                # cannot replace the first run, even with the same finish time.
                db.execute("""INSERT OR IGNORE INTO incidents(ticket,reason)
                           SELECT ticket,'restart' FROM starts JOIN invitations USING(rally)
                           WHERE state='driving'""")
                db.execute("""UPDATE starts SET state='interrupted' WHERE state='driving'
                           AND ticket IN (SELECT ticket FROM incidents)""")
                return
            if db.execute("""SELECT 1 FROM starts JOIN invitations USING(rally)
                           WHERE ticket=?""", (row["ticket"],)).fetchone():
                capture["weekend_v3"] = True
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
                booked = db.execute("SELECT ticket FROM bookings WHERE rally=? AND ss=?",
                                    (row["rally"], row["ss"]+1)).fetchone()
                db.execute("""INSERT INTO starts(rally,pilot,ss,state,ticket,request)
                              VALUES (?,?,?,'ready',?,?)""",
                           (row["rally"], row["pilot"], row["ss"]+1, booked[0] if booked else uuid.uuid4().hex, row["request"]))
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
        # Never hold a game/SQLite lock across the network. Multiple finish callbacks
        # and manual retries drain the same durable queue in stage order.
        with self.upload_lock:
            with self.transaction() as db:
                rows = db.execute("""SELECT s.*,l.championship,n.rally AS native_link FROM starts s
                    JOIN linked l ON s.rally=l.rally LEFT JOIN native_links n ON n.rally=l.rally
                    JOIN bookings b ON b.ticket=s.ticket WHERE s.pilot=? AND s.rally=? AND s.state='finished'
                    AND b.receipt IS NULL ORDER BY s.ss""", (pilot, event)).fetchall()
            for row in rows:
                self.submit(pilot, row)
        return self.status(event)

    def submit(self, pilot, row):
        if row["native_link"]:
            with self.transaction() as db:
                route = json.loads(db.execute("SELECT route FROM rallies WHERE id=?", (row["rally"],)).fetchone()[0])
            stage = route[row["ss"]-1]
            run = dict(mode="DefaultRally", stage_id=stage["stage"], car_id=stage["car"], start_observed=True,
                       result_hash=row["result"], raw_time_ms=row["raw"], penalty_ms=row["penalty"])
        else:
            folder = self.engine.data / "captures"
            path = (folder / row["trace"]).with_suffix(".json")
            require(path.resolve().parent == folder.resolve(), "mismatch")
            run = publication_payload(path)
            require((run["result_hash"], run["raw_time_ms"], run["penalty_ms"]) ==
                    (row["result"], row["raw"], row["penalty"]), "mismatch")
        answer = self.remote(pilot, row["championship"], "finish", native=bool(row["native_link"]),
                             ticket=row["ticket"], ss=row["ss"], run=run, total_ms=row["total"])
        receipt = answer.get("receipt")
        require(answer.get("ticket") == row["ticket"] and answer.get("ss") == row["ss"]
                and answer.get("result_hash") == row["result"] and answer.get("total_ms") == row["total"]
                and isinstance(receipt, str) and re.fullmatch("[0-9a-f]{32}", receipt), "server")
        with self.transaction() as db:
            db.execute("UPDATE bookings SET receipt=? WHERE ticket=?", (receipt, row["ticket"]))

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
        fields = {"directory": set(), "invitation": {"code"}, "register": {"code", "account", "car", "accepted"},
                  "invited_events": set(), "check_invitation": {"event"}, "enter_invitation": {"event"}, "publish_native": {"event", "championship"}, "native_events": set(), "enter_native": {"event"}, "standings": {"event"},
                  "weekend": {"event"}, "website": set(), "enter_online": {"event"}, "sync": {"event"},
                  "overview": set(), "permissions": set(), "catalog": set(), "live": set(),
                  "create": {"title", "car", "stages"}, "join": {"event"}, "start": {"event", "ss"},
                  "start_auto": {"event", "ss"}, "retire": {"event", "ss"}, "preview": {"title", "car", "stages"}, "status": {"event"}}
        require(op in fields and set(body) == fields[op] | {"op"})
        if self.mode == "installed":
            require(op in ("directory", "invitation", "register", "permissions", "overview", "invited_events", "check_invitation", "enter_invitation",
                           "weekend", "standings", "sync", "retire", "status", "live"), "forbidden")
            if op == "permissions":
                return {"organizer": False, "launcher": self.launcher.exe.is_file()}
            if op == "weekend":
                with self.engine.race_lock:
                    scheduled = self.engine.race_ticket
                    require(not scheduled or time.monotonic() >= scheduled[1], "busy")
                    return self.start(body["event"], 1, weekend=True)
        if op in ("directory", "invitation", "register"):
            return self.directory(op, body)
        if op == "invited_events":
            return self.invited_events()
        if op == "check_invitation":
            return self.check_invitation(body["event"])
        if op == "enter_invitation":
            return self.enter_online(body["event"], native=3)
        if op == "publish_native":
            return self.publish_native(body["event"], body["championship"])
        if op == "native_events":
            return self.native_events()
        if op == "standings":
            return self.standings(body["event"])
        if op == "enter_native":
            return self.enter_online(body["event"], native=True)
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
