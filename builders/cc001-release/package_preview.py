#!/usr/bin/env python3
"""Package TestCode previews without Git data, secrets, or federation payloads."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

BASE = "ccd2f41a1a3be4c6e98ae9b36de9e905f7778bdf"
SPEED_TREE = "4890a3b59ea106a2ad7151866d416438f139adcd"
VERSIONS = ("satnav-rn126", "satnav-testcode-walk-dial-02")
RUNTIME = {"atlas", "bootstrap", "data", "ui", "state", "releases"}
TOP = {"LICENSE", "NOTICE"}
TOOL_PATHS = ("tools/satnav/",)

def packaging(root, output):
    root = root.resolve(strict=True)
    def git(*args):
        return subprocess.check_output(["git", *args], cwd=root).decode()
    if git("rev-parse", "HEAD").strip() != BASE or git("write-tree").strip() != SPEED_TREE or git("diff", "--name-only"):
        raise ValueError("Build from the exact pinned candidate 01/02 source tree")
    tracked = git("ls-files", "-z").split("\0")
    paths = {p for p in tracked if p and (
        p in TOP or p.startswith(TOOL_PATHS) or
        (p.partition("/")[0] in RUNTIME and not p.startswith("atlas/v/")))}
    for v in VERSIONS:
        folder = root / "atlas/v" / v
        m = json.loads((folder / "current.json").read_text())
        paths.update(p.relative_to(root).as_posix() for p in folder.iterdir() if p.is_file())
        for raw, digest in [(m["shell"]["index"], None)] + [(c["path"], c["sha256"]) for c in m["cartridges"]]:
            file = (folder / raw).resolve()
            rel = file.relative_to(root).as_posix()
            if not file.is_file() or rel not in paths:
                raise ValueError(f"Missing archive dependency: {rel}")
            if digest and hashlib.sha256(file.read_bytes()).hexdigest() != digest:
                raise ValueError(f"Cartridge mismatch in {v}: {rel}")
    readme = """GridAtlas / CC-001 / TestCode only

Unzip, open a terminal in the extracted folder, and run:
  python3 -m http.server 8873 --bind 127.0.0.1

Dial-only:
  http://127.0.0.1:8873/atlas/v/satnav-rn126/
Mapped walking and dial:
  http://127.0.0.1:8873/atlas/v/satnav-testcode-walk-dial-02/?routing-pilot=cc001

Enable GridAtlas location first. Select Walking in the SatNav guidance mode,
then choose one destination and start guidance. The dial's units selector is
separate. Basemap and walking data require network access. This is a test-only
snapshot, not a production or iPhone acceptance result. No new road data is
included: the app refers to the inherited, pinned federation on GitHub.
"""
    def add(z, name, data):
        info = ZipInfo(name, date_time=(2026, 12, 11, 0, 0, 0))
        info.external_attr = 0o100644 << 16
        z.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=5)
    for p in paths:
        src = root / p
        if src.is_symlink() or not src.is_file() or root not in src.resolve().parents:
            raise ValueError(f"Unpackaged or unsafe runtime path: {p}")
    with ZipFile(output, "x") as z:
        add(z, "TESTCODE-START.txt", readme.encode())
        for p in sorted(paths):
            src = root / p
            add(z, p, src.read_bytes())
    with ZipFile(output) as z:
        if z.testzip() is not None:
            raise ValueError("Archive failed integrity validation")
    with output.open("rb") as archive:
        digest = hashlib.file_digest(archive, "sha256").hexdigest()
    print(json.dumps({"files": len(paths)+1, "bytes": output.stat().st_size, "sha256": digest}))

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("gridatlas", type=Path)
    p.add_argument("archive", type=Path)
    args = p.parse_args()
    packaging(args.gridatlas, args.archive)
