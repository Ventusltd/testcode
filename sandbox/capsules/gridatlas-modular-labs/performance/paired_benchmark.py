"""MOD-09: paired command benchmark; no publication or network actions of its own.

Commands must be reviewed offline adapters emitting a final JSON object:
{"scenario": "...", "revision": "...", "checks": {"check-id": true}}
"""
import argparse
import json
import math
import platform
import statistics
import subprocess
import sys
import time
from pathlib import Path


def sample(command, scenario, revision, checks, timeout):
    start = time.perf_counter()
    result = {"command": command}
    try:
        p = subprocess.run(command, capture_output=True, text=True,
                           timeout=timeout, check=False)
        result.update(returncode=p.returncode, stdout=p.stdout, stderr=p.stderr)
        receipt = json.loads(p.stdout.strip().splitlines()[-1])
        expected = {key: True for key in checks}
        result["pass"] = (p.returncode == 0 and isinstance(receipt, dict)
                          and receipt.get("scenario") == scenario
                          and receipt.get("revision") == revision
                          and isinstance(receipt.get("checks"), dict)
                          and set(receipt["checks"]) == set(expected)
                          and all(v is True for v in receipt["checks"].values()))
    except (OSError, subprocess.TimeoutExpired, ValueError, IndexError) as exc:
        result.update({"pass": False, "error": str(exc)})
    result["seconds"] = time.perf_counter() - start
    return result


def benchmark(spec):
    checks = spec["checks"]
    repeat = spec.get("repeat", 5)
    timeout = spec.get("timeout_seconds", 60)
    scenario, revision = spec["scenario"], spec["revision"]
    mode = spec["mode"]
    if (not isinstance(checks, list) or not checks
        or not all(isinstance(x, str) and x for x in checks)
        or len(set(checks)) != len(checks)
        or type(repeat) is not int or repeat < 2 or repeat > 100
        or type(timeout) not in (int, float) or not math.isfinite(timeout)
        or timeout <= 0 or timeout > 3600
        or not isinstance(scenario, str) or not scenario
        or not isinstance(revision, str) or not revision
        or mode not in ("synthetic", "application")):
        raise ValueError("invalid benchmark specification")
    for key in ("isolated", "full"):
        cmd = spec[key]
        if not isinstance(cmd, list) or not cmd or not all(
                isinstance(x, str) and x for x in cmd):
            raise ValueError("commands must be nonempty argument lists")
    rows = []
    for pair in range(repeat):
        for key in (("isolated", "full") if pair % 2 == 0 else ("full", "isolated")):
            row = sample(spec[key], scenario, revision, checks, timeout)
            rows.append(dict(row, pair=pair, variant=key))
    valid = all(row["pass"] for row in rows)
    out = {"mode": mode, "scenario": scenario, "revision": revision,
           "platform": platform.platform(), "python": sys.version,
           "timing_scope": "command wall time including startup; not browser-only",
           "memory": "not measured", "source_bytes_loaded": "not measured",
           "pairs": repeat, "valid": valid, "rows": rows,
           "comparison": None}
    if valid:
        med = {key: statistics.median(r["seconds"] for r in rows
                    if r["variant"] == key) for key in ("isolated", "full")}
        out["comparison"] = {"median_seconds": med,
            "median_wall_time_ratio_full_over_isolated": med["full"]/med["isolated"]}
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("spec", type=Path)
    args = parser.parse_args()
    out = benchmark(json.loads(args.spec.read_text(encoding="utf-8")))
    print(json.dumps(out, indent=2))
    return 0 if out["valid"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
