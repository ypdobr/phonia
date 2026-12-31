"""Runs the team package `sprachanalyse` in its own process, started by `router.py`.

A missing Python package, a crash or too little memory only ends this process. The web server
keeps running and the exercises fall back to the labelled simulation.

Protocol: one JSON object per line. First line out: {"ready": true} or {"ready": false, "error": "..."}.
Afterwards one line in ({"id", "path", "text"}) gives one line out ({"id", "result"} or {"id", "error"}).
"""
from __future__ import annotations

import json
import os
import sys
import traceback
from pathlib import Path


def main() -> int:
    channel = os.fdopen(os.dup(1), "w", encoding="utf-8", newline="\n")
    os.dup2(2, 1)  # anything the package prints goes to the log, not into the protocol
    sys.stdout = sys.stderr
    try:
        Path("/proc/self/oom_score_adj").write_text("900")  # if memory runs out, end this process first
    except OSError:
        pass

    def send(obj: dict) -> None:
        channel.write(json.dumps(obj) + "\n")
        channel.flush()

    sys.path.insert(0, sys.argv[1])
    try:
        from sprachanalyse import analysiere, json_safe

        analysiere(sys.argv[2], "Tasche")  # loads the model once, so that the first learner does not wait
    except BaseException as exc:
        traceback.print_exc()
        send({"ready": False, "error": f"{type(exc).__name__}: {exc}"[:400]})
        return 1
    send({"ready": True})

    for line in sys.stdin:
        job = json.loads(line)
        try:
            send({"id": job["id"], "result": json_safe(analysiere(job["path"], job["text"] or None))})
        except Exception as exc:
            traceback.print_exc()
            send({"id": job["id"], "error": f"{type(exc).__name__}: {exc}"[:400]})
    return 0


if __name__ == "__main__":
    sys.exit(main())
