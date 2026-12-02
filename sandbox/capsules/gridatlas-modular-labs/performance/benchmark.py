"""MOD-09: time the unchanged native dock pilot; never claim integrated acceptance."""
import argparse
import json
import math
import platform
import statistics
import subprocess
import sys
import time
from pathlib import Path

COMMIT = '1059f8ca9ecc36242c2f55e29cc3a3cca754d004'
SHA = 'b465c5252428102ec701c9d12f96cdb4cf7f4d2ff7e6c16081dc70aaf892a833'
VIEWS = [(320,568),(393,852),(852,393),(1440,900),(2560,1440)]
EXPECTED = {(e,*v) for e in ('chromium','webkit') for v in VIEWS}


def validate(rows, returncode):
    if returncode != 0:
        raise ValueError('pilot process failed')
    cases = [r for r in rows if 'viewport' in r]
    keys = [(r['engine'],*r['viewport']) for r in cases]
    if len(keys) != len(EXPECTED) or set(keys) != EXPECTED:
        raise ValueError('missing, duplicate or unexpected scenario')
    if any(r.get('result') != 'PASS' or r.get('source_sha256') != SHA
           or r.get('fixture') != 'synthetic DOM' or
           not math.isfinite(r['seconds']) or r['seconds'] < 0 for r in cases):
        raise ValueError('invalid scenario evidence')
    neg = [r for r in rows if r.get('negative_control') == 'corrupted source rejected']
    if len(neg) != 1 or neg[0].get('result') != 'PASS':
        raise ValueError('missing source corruption control')
    end = [r for r in rows if 'planned' in r]
    if len(end) != 1 or end[0] != {'planned':10,'failures':[],'commit':COMMIT}:
        raise ValueError('invalid final receipt')
    return sum(r['seconds'] for r in cases)


def self_test():
    import copy
    rows = [{'negative_control':'corrupted source rejected','result':'PASS'}]
    rows += [dict(engine=e,viewport=[w,h],result='PASS',source_sha256=SHA,
                  fixture='synthetic DOM',seconds=.25) for e,w,h in sorted(EXPECTED)]
    rows += [dict(planned=10,failures=[],commit=COMMIT)]
    assert validate(rows,0) == 2.5
    bad = [(rows,1),(rows[:-1],0),(rows[1:],0),(rows+[rows[1]],0),(rows[:1]+rows[2:],0)]
    for field,value in [('source_sha256','bad'),('result','FAIL'),('seconds',float('nan')),
                        ('seconds',-1),('fixture','integrated')]:
        changed = copy.deepcopy(rows)
        changed[1][field] = value
        bad.append((changed,0))
    for data,rc in bad:
        try:
            validate(data,rc)
        except ValueError:
            continue
        raise AssertionError('invalid receipt accepted')
    print(json.dumps({'self_test':'PASS','positive':1,'negative':len(bad),
                      'browser_execution':False}))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--self-test',action='store_true')
    p.add_argument('--gridatlas',type=Path)
    p.add_argument('--repeats',type=int,default=3)
    p.add_argument('--out',type=Path)
    a = p.parse_args()
    if a.self_test:
        self_test()
        return
    if not a.gridatlas or not a.out or a.repeats < 1:
        p.error('--gridatlas, --out and positive --repeats required')
    pilot = Path(__file__).resolve().parents[1]/'pilot.py'
    a.out.mkdir(parents=True,exist_ok=False)
    runs = []
    for i in range(a.repeats):
        start = time.perf_counter()
        proc = subprocess.run([sys.executable,str(pilot),'--gridatlas',str(a.gridatlas.resolve())],
                              capture_output=True,text=True)
        elapsed = time.perf_counter()-start
        (a.out/f'{i}.stdout.jsonl').write_text(proc.stdout)
        (a.out/f'{i}.stderr.txt').write_text(proc.stderr)
        run = {'wall_seconds':elapsed,'exit_code':proc.returncode}
        try:
            run['scenario_seconds'] = validate([json.loads(s) for s in proc.stdout.splitlines()],proc.returncode)
            run['status'] = 'PASS_ISOLATED'
        except (ValueError,KeyError,TypeError) as exc:
            run.update(status='FAILED_OR_INCOMPLETE',reason=str(exc))
        runs.append(run)
    passed = all(r['status']=='PASS_ISOLATED' for r in runs)
    result = {'commit':COMMIT,'source_bytes':4059,'platform':platform.platform(),
              'python':sys.version,'runs':runs,'all_runs_passed':passed,
              'median_wall_seconds':statistics.median(r['wall_seconds'] for r in runs) if passed else None,
              'memory_bytes':None,'browser_startup_seconds':None,'full_app_speedup':None,
              'scope':'synthetic DOM only; process wall time includes startup, provenance and teardown'}
    (a.out/'summary.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps(result))
    if not passed:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
