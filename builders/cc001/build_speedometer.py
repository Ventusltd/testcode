#!/usr/bin/env python3
"""Build the pinned CC-001 speedometer in a fresh GridAtlas Git worktree."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

BASE = "ccd2f41a1a3be4c6e98ae9b36de9e905f7778bdf"
PATCH = "c66fde759e35591d09d3a02739beeb0b1fcfef89a9846dde210f2228165791b5"
TREE = "4890a3b59ea106a2ad7151866d416438f139adcd"

def run(cwd, *args, capture=False):
    return subprocess.run(args, cwd=cwd, check=True, text=True, stdout=subprocess.PIPE if capture else None).stdout

def build(source, patch, target):
    if target.exists():
        raise SystemExit("refusing to replace a previous build")
    if hashlib.sha256(patch.read_bytes()).hexdigest() != PATCH:
        raise SystemExit("unexpected patch digest")
    run(source, "git", "worktree", "add", "--detach", str(target), BASE)
    run(target, "git", "apply", "--index", str(patch))
    tree = run(target, "git", "write-tree", capture=True).strip()
    if tree != TREE:
        raise SystemExit(f"unexpected candidate tree: {tree}")
    run(target, "node", "tools/satnav/regional/cc001-speed-preview.mjs")
    root = target / "atlas/v/satnav-rn126"
    index = json.loads((root / "current.json").read_text())
    if index["composition_id"] != "satnav-rn126":
        raise SystemExit("wrong generated composition")
    files = {p.name: {"bytes": p.stat().st_size, "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
             for p in sorted(root.iterdir()) if p.is_file()}
    for slot in index["cartridges"]:
        path = (root / slot["path"]).resolve()
        if target not in path.parents:
            raise SystemExit(f"slot leaves the preview tree: {path}")
        if not path.is_file():
            raise SystemExit(f"missing cartridge: {path}")
        body = path.read_bytes().replace(b"\r\n", b"\n")
        if hashlib.sha256(body).hexdigest() != slot["sha256"]:
            raise SystemExit(f"cartridge hash mismatch: {path}")
    receipt = {"base": BASE, "patched_tree": tree, "composition": index["composition_id"],
               "relative_entry": "atlas/v/satnav-rn126/index.html", "generated": files,
               "browser_acceptance": "not-run-by-builder"}
    (target / "testcode-build.json").write_text(json.dumps(receipt, indent=2) + "\n")
    print(json.dumps(receipt))

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gridatlas_repo", type=Path)
    parser.add_argument("codex_patch", type=Path)
    parser.add_argument("fresh_output_checkout", type=Path)
    args = parser.parse_args()
    build(*(path.resolve() for path in vars(args).values()))
