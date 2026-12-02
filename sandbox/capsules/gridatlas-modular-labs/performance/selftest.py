"""Repeatable synthetic validation of the paired benchmark, not GridAtlas."""
import json
import sys
from pathlib import Path
from paired_benchmark import benchmark

receipt = {"scenario": "synthetic-fixture", "revision": "fixture-v1",
           "checks": {"identity": True, "click": True}}

def cmd(r=receipt, extra=""):
    return [sys.executable, "-c", "import json; print("+repr(json.dumps(r))+");"+extra]

spec = {"scenario": receipt["scenario"], "revision": receipt["revision"],
        "checks": list(receipt["checks"]), "mode": "synthetic",
        "repeat": 2, "timeout_seconds": 2, "isolated": cmd(), "full": cmd()}
cases = {
    "healthy": spec,
    "missing_check": dict(spec, full=cmd(dict(receipt, checks={"identity": True}))),
    "false_check": dict(spec, full=cmd(dict(receipt, checks={"identity": True, "click": False}))),
    "wrong_revision": dict(spec, full=cmd(dict(receipt, revision="other"))),
    "wrong_scenario": dict(spec, full=cmd(dict(receipt, scenario="other"))),
    "nonzero": dict(spec, full=cmd(extra="raise SystemExit(7)")),
    "malformed": dict(spec, full=[sys.executable, "-c", 'print("invalid")']),
    "timeout": dict(spec, timeout_seconds=.1, full=[sys.executable, "-c", "import time; time.sleep(2)"]),
    "missing_command": dict(spec, full=["/nonexistent/mod09-command"])
}
results = {}
for name, s in cases.items():
    r = benchmark(s)
    if r["valid"] != (name == "healthy") or (r["comparison"] is not None) != (name == "healthy"):
        raise AssertionError(name)
    results[name] = r
for name, s in [("empty_checks", dict(spec, checks=[])),
                ("duplicate_checks", dict(spec, checks=["identity", "identity"])),
                ("invalid_repeat", dict(spec, repeat=1))]:
    try:
        benchmark(s)
    except ValueError:
        results[name] = {"rejected": True}
    else:
        raise AssertionError(name)
if len(sys.argv) == 2:
    Path(sys.argv[1]).write_text(json.dumps(results, indent=2), encoding="utf-8")
print(json.dumps({"cases": len(results), "passed": len(results),
                  "subprocess_samples": sum(len(x.get("rows", [])) for x in results.values()),
                  "healthy": results["healthy"]["comparison"]}, indent=2))
