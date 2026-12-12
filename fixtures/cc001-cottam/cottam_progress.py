#!/usr/bin/env python3
"""Synthetic Cottam panel-ledger scale trial. Never reports observed project progress."""
import argparse
import hashlib
import json
from pathlib import Path
import sqlite3
import tempfile
from time import perf_counter

PLAN=1_000_000
BLOCK=10_000
SITES=("Cottam 1","Cottam 2","Cottam 3a","Cottam 3b")
UNASSESSED=0
INSTALLED=1
VERIFIED=2

def panel_event(db, rows):
    """Accept only newer per-panel revisions. Exact replays are idempotent."""
    with db:
        db.executemany("""
            INSERT INTO current (panel,revision,stage) VALUES (?,?,?)
            ON CONFLICT(panel) DO UPDATE SET revision=excluded.revision,stage=excluded.stage
            WHERE excluded.revision>current.revision
        """,rows)

def db_open(path):
    db=sqlite3.connect(path)
    db.execute('PRAGMA cache_size=-8192')
    db.execute(f'''CREATE TABLE current(
      panel INTEGER PRIMARY KEY CHECK(typeof(panel)='integer' AND panel BETWEEN 1 AND {PLAN}),
      revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision>0),
      stage INTEGER NOT NULL CHECK(typeof(stage)='integer' AND stage BETWEEN 0 AND 2))''')
    return db

def register(path):
    raw=path.read_bytes()
    match, = [r for r in json.loads(raw)["records"]
               if r.get("repd_ref")=="10914" and r.get("technology")=="solar"]
    assert match["planning_application_reference"]=="EN010133"
    assert match["source_row_sha256"]=="886aa7f66a4357aa42b1799caaf68109232bc103d35cc53a29c74f9f9b2f937c"
    return {"name":match["name"],"repdRef":"10914","planningRef":"EN010133",
      "repdProjectPoint":[match["longitude"],match["latitude"]],"repdPointIsNotEntrance":True,
      "registrySha256":hashlib.sha256(raw).hexdigest(),"registerStatus":match["status"],
      "registerRecordUpdated":match["source_record_updated"]}

def summarize(db):
    counts={i+1:{"syntheticBlock":i+1,"site":SITES[i//25],
                 "planned":BLOCK,"installedReported":0,"verified":0} for i in range(PLAN//BLOCK)}
    for block,installed,verified in db.execute(f"""
      SELECT 1+(panel-1)/{BLOCK},sum(stage>=1),sum(stage=2) FROM current GROUP BY 1
    """):
        counts[block]["installedReported"]=installed
        counts[block]["verified"]=verified
    totals={k:sum(x[k] for x in counts.values()) for k in ("planned","installedReported","verified")}
    return totals,list(counts.values())

def demo(path):
    real=register(path)
    now=perf_counter()
    with tempfile.TemporaryDirectory(dir=TMPBASE) as folder, db_open(Path(folder)/"test.sqlite") as db:
        for start in range(1,PLAN+1,5000):
            panel_event(db,((i,1,VERIFIED if i<=480_000 else INSTALLED if i<=620_000 else UNASSESSED)
                            for i in range(start,start+5000)))
        old,_=summarize(db)
        assert old=={"planned":1_000_000,"installedReported":620_000,"verified":480_000}
        assert db.execute("SELECT count(*) FROM current").fetchone()[0]==PLAN
        panel_event(db,((i,1,VERIFIED) for i in range(1,1001))) # reconnect/replay
        assert summarize(db)[0]==old
        panel_event(db,[(1,2,UNASSESSED),(620_001,2,INSTALLED)]) # correction + new installation
        panel_event(db,[(1,1,VERIFIED)]) # delayed stale packet must not undo correction
        totals,blocks=summarize(db)
        assert totals=={"planned":1_000_000,"installedReported":620_000,"verified":479_999}
        copied=totals.copy()
        try: panel_event(db,[(PLAN+1,9,VERIFIED)])
        except sqlite3.IntegrityError: pass
        else: raise AssertionError("nonexistent panel accepted")
        assert summarize(db)[0]==copied
    public={"dataset":"SIMULATION ONLY — no actual panel observations",
            "project":real,"assumptions":{"panelCount":PLAN,"syntheticBlocks":len(blocks),
            "note":"Block sizes and allocation are synthetic; no field boundaries, capacity inference or access claim."},
            "cases":["1,000,000 unique IDs","1,000 replayed updates ignored","newer correction retained over stale packet",
                     "out-of-plan ID rejected"],"totals":totals,"blocks":blocks}
    return public,perf_counter()-now

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("registry",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--scratch",type=Path,required=True)
    a=p.parse_args()
    TMPBASE=a.scratch.resolve()
    r,seconds=demo(a.registry)
    with a.output.open("x") as f: json.dump(r,f,indent=2);f.write("\n")
    print(json.dumps({"totals":r["totals"],"seconds":round(seconds,3),
                      "smallMapPayloadBytes":a.output.stat().st_size,"cases":r["cases"]}))
