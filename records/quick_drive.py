"""Local rally preview and launch. The installed client always uses its bundled host."""
import json
import os
import re
import subprocess
from pathlib import Path


class PracticeError(ValueError):
    """Stable error keys translated in the practice view."""


TIMES = ("morning", "noon", "evening", "night")
WEATHER = ("clear", "lightclouds", "heavyclouds", "lightfog", "heavyfog", "lightrain",
           "heavyrain", "storm", "lightsnow", "heavysnow", "blizzard")
MINIMUM = {"lightrain": 20, "heavyrain": 25, "storm": 25}


def require(ok, key="invalid"):
    if not ok:
        raise PracticeError(key)


class QuickDrive:
    executable = "quick drive.exe"
    def __init__(self, path):
        self.exe = Path(path)

    def call(self, action, stage=None, previous=None, calendar=None):
        require(self.exe.is_absolute() and self.exe.name.lower() == self.executable
                and self.exe.is_file(), "launcher")
        args = [str(self.exe), "-Action", action]
        if calendar is not None:
            args += ["-Calendar", calendar]
        if previous is not None:
            require(re.fullmatch("[0-9a-f]{32}", previous), "mismatch")
            args += ["-RequestId", previous]
        if stage:
            args += ["-Stage", stage["stage"], "-Car", stage["car"], "-Mode", "hotlap",
                     "-TimeOfDay", stage["time_of_day"], "-Weather", stage["weather"],
                     "-Wetness", str(stage["wetness_percent"]), "-Snow", str(stage["snow_percent"])]
        try:
            run = subprocess.run(args, cwd=self.exe.parent, capture_output=True, check=True,
                                 timeout=315 if action in ("Start", "RallyStart", "RallyNext", "Weekend") else 45, creationflags=0x08000000)
            result = json.loads(run.stdout.splitlines()[-1])
        except (OSError, IndexError, ValueError, subprocess.SubprocessError) as exc:
            raise PracticeError("launcher") from exc
        require(isinstance(result, dict), "launcher")
        return result

    def catalog(self, *, allow_empty=False):
        data = self.call("Catalog")
        if data.get("setup") in ("game", "build"):
            raise PracticeError(data["setup"])
        stages = []
        for row in data["stages"]:
            if not re.fullmatch(r"ContourLidar[a-fA-F0-9]+FullForward", row["Id"]):
                continue
            weather = [w for w in WEATHER if w in row["weather"]]
            if weather:
                stages.append({"id": row["Id"], "name": row["Name"], "weather": weather,
                               "snow": row.get("snow_allowed") is True})
        require(stages or allow_empty, "no_stages")
        cars = [{"id": c["Id"], "name": c["Name"]} for c in data["cars"]
                if re.fullmatch(r"[a-zA-Z0-9_]+", c["Id"])]
        return {"stages": stages, "cars": cars, "times": list(TIMES), "minimum": MINIMUM,
                "setup": data.get("setup"), "adapter": data.get("adapter_ready") is True}

    def preview(self, request, *, continuous=False, weekend=False):
        result = self.call("Preview", request)
        if weekend:
            require(result.get("native_weekend") is True, "upgrade")
        if continuous:
            require(result.get("rally_continuation") is True, "upgrade")
        require(result.get("adapter_ready") is True, "adapter")
        selection = result["selection"]
        require(result["state"] == "preview" and selection["mode"] == "hotlap" and
                all(selection[k] == request[k] for k in
                    ("stage", "car", "time_of_day", "weather", "wetness_percent", "snow_percent"))
                and re.fullmatch(r"\d\d:\d\d", selection["start_clock"]), "mismatch")
        return {key: selection[key] for key in
                ("stage", "stage_name", "car", "car_name", "time_of_day", "start_clock", "weather",
                 "wetness_percent", "snow_percent", "build", "world")}

    def weekend(self, stages):
        """One native offline calendar. Do not issue RallyNext for its second stage."""
        first = stages[0]
        calendar = ",".join("{stage}:{time_of_day}:{weather}:{wetness_percent}:{snow_percent}".format(**s)
                            for s in stages)
        result = self.call("Weekend", first, calendar=calendar)
        proof = ("Service park confirmed {stage} {car} weekend {world} {time_of_day} {start_clock} "
                 "{weather} wetness={wetness_percent}% snow={snow_percent}% calendar=").format(**first)
        def row(s):
            hour, minute = map(int, s["start_clock"].split(":"))
            return "{stage}:{clock}:{weather}:{wetness_percent}:{snow_percent}".format(**s, clock=hour*60+minute)
        require(result.get("state") == "park" and result.get("detail") == proof + ",".join(map(row, stages))
                and re.fullmatch("[0-9a-f]{32}", result.get("id", "")), "mismatch")
        return result["id"]

    def check_steam(self):
        """Avoid spending a remote reservation while Steam isn't running."""
        shell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
        run = subprocess.run([str(shell), "-NoProfile", "-NonInteractive", "-Command",
                              "if(Get-Process steam -ErrorAction SilentlyContinue){exit 0};exit 1"],
                             timeout=15, capture_output=True, creationflags=0x08000000)
        require(run.returncode == 0, "steam")

    def check_closed(self):
        # Match the same game processes as Quick Drive, before spending a start.
        shell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
        run = subprocess.run([str(shell), "-NoProfile", "-NonInteractive", "-Command",
                              "if(Get-Process acr,acr-*,AssettoCorsaRally* -ErrorAction SilentlyContinue)"
                              "{exit 2};exit 0"], timeout=15, capture_output=True, creationflags=0x08000000)
        require(run.returncode == 0, "close_game")

    def at_park(self, previous):
        return self.call("RallyReady", previous=previous).get("ready") is True

    def start(self, stage, *, continuous=False, previous=None):
        action = "RallyNext" if previous else "RallyStart" if continuous else "Start"
        result = self.call(action, stage, previous)
        proof = ("Service park confirmed {stage} {car} hotlap {world} {time_of_day} {start_clock} "
                 "{weather} wetness={wetness_percent}% snow={snow_percent}%").format(**stage)
        require(result.get("state") == "park" and result.get("detail") == proof
                and re.fullmatch("[0-9a-f]{32}", result.get("id", "")), "mismatch")
        return result["id"]


class RallyLauncher(QuickDrive):
    """Private to this version. No user config, environment or invitation paths."""
    executable = "rallyhost.exe"

    def __init__(self):
        super().__init__(Path(__file__).resolve().parents[1] / "rally" / "RallyHost.exe")
