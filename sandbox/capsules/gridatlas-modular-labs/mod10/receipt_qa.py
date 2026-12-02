"""Independent receipt QA for PR 28; no production imports or network access."""
import argparse
import copy
import json
import math
from pathlib import Path

VIEWS = [(320,568),(393,852),(852,393),(1440,900),(2560,1440)]
EXPECTED = {(e,w,h) for e in ('chromium','webkit') for w,h in VIEWS}
COMMIT = '1059f8ca9ecc36242c2f55e29cc3a3cca754d004'
SHA = 'b465c5252428102ec701c9d12f96cdb4cf7f4d2ff7e6c16081dc70aaf892a833'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def number(v):
    return type(v) in (int,float) and math.isfinite(v)


def validate(rows):
    seen = set()
    negatives = summaries = 0
    for r in rows:
        require(isinstance(r,dict), 'non-object receipt')
        if 'negative_control' in r:
            require(r == {'negative_control':'corrupted source rejected','result':'PASS'}, 'bad negative control')
            negatives += 1
        elif 'planned' in r:
            require(r == {'planned':10,'failures':[],'commit':COMMIT}, 'bad summary')
            summaries += 1
        else:
            v = r.get('viewport')
            require(isinstance(v,list) and len(v)==2 and all(type(x) is int for x in v), 'bad viewport')
            key = (r.get('engine'),*v)
            require(key in EXPECTED and key not in seen, 'unexpected or duplicate scenario')
            require(r.get('result')=='PASS' and r.get('fixture')=='synthetic DOM' and r.get('source_sha256')==SHA, 'status, fixture or source mismatch')
            require(number(r.get('seconds')) and r['seconds']>=0, 'bad duration')
            rects = r.get('geometry')
            require(isinstance(rects,list) and len(rects)==4, 'missing control geometry')
            w,h = v
            for b in rects:
                require(isinstance(b,dict) and all(number(b.get(k)) for k in ('x','y','w','h')), 'bad geometry')
                require(b.get('hit') is True and b['w']>=44 and b['h']>=44 and b['x']>=0 and b['y']>=0 and b['x']+b['w']<=w+1 and b['y']+b['h']<=h+1, 'unsafe control geometry')
            require(max(b['y'] for b in rects)-min(b['y'] for b in rects)<=1, 'misaligned controls')
            require(all(a['x']+a['w']<=b['x']+1 for a,b in zip(rects,rects[1:])), 'overlap')
            seen.add(key)
    require(seen==EXPECTED and negatives==1 and summaries==1, 'incomplete receipt set')
    return {'status':'STRUCTURE_PASS_ONLY','scenarios':len(seen),'negative_receipts':negatives,'integrated_acceptance':False}


def self_test():
    sample = [{'negative_control':'corrupted source rejected','result':'PASS'}]
    for e,w,h in sorted(EXPECTED):
        sample.append(dict(engine=e,viewport=[w,h],source_sha256=SHA,seconds=.01,fixture='synthetic DOM',result='PASS',geometry=[dict(x=8+i*48,y=h-52,w=44,h=44,hit=True) for i in range(4)]))
    sample.append(dict(planned=10,failures=[],commit=COMMIT))
    validate(sample)
    mutations = [lambda r:r.pop(1),lambda r:r.append(r[1]),lambda r:r.pop(0),lambda r:r.pop(),lambda r:r[1].update(source_sha256='wrong'),lambda r:r[1].update(result='SKIP'),lambda r:r[1]['geometry'][0].update(w=43),lambda r:r[1]['geometry'][0].update(hit=False),lambda r:r[1]['geometry'][1].update(x=9),lambda r:r[-1].update(failures=['error']),lambda r:r[1].update(seconds=float('nan')),lambda r:r[1].update(geometry=[]),lambda r:r[1].update(fixture='integrated'),lambda r:r[1].update(engine='other')]
    for i,mutate in enumerate(mutations,1):
        bad = copy.deepcopy(sample)
        mutate(bad)
        try:
            validate(bad)
        except ValueError:
            continue
        raise RuntimeError(f'mutation {i} accepted')
    print(json.dumps({'fixture':'fabricated QA receipts only','valid':1,'rejected_mutations':len(mutations),'browser_runs':0}))


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('receipt',nargs='?',type=Path)
    p.add_argument('--self-test',action='store_true')
    a=p.parse_args()
    if a.self_test:
        self_test()
    elif a.receipt:
        print(json.dumps(validate([json.loads(line) for line in a.receipt.read_text().splitlines() if line.strip()])))
    else:
        p.error('provide receipt or --self-test')
