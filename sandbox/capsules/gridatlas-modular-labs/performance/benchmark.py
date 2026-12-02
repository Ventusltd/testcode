"""Measure paired commands; exit zero is not application acceptance."""
import argparse
import hashlib
import json
import platform
import re
import statistics
import subprocess
import sys
import time
from pathlib import Path


def validate(spec):
    for k in ('scenario', 'fixture', 'acceptance_contract', 'revision'):
        if not isinstance(spec.get(k), str) or not spec[k].strip():
            raise ValueError(f'missing {k}')
    if not re.fullmatch(r'[0-9a-f]{40}', spec['revision']):
        raise ValueError('revision must be a full Git SHA')
    for arm in ('isolated', 'full'):
        cmd = spec.get(arm)
        if not isinstance(cmd, list) or not cmd or not all(isinstance(x, str) and x for x in cmd):
            raise ValueError(f'invalid argv: {arm}')
    if spec['isolated'] == spec['full']:
        raise ValueError('identical commands are not a comparison')


def run_one(argv, timeout):
    start = time.perf_counter()
    result = {'status': 'ERROR', 'returncode': None}
    try:
        p = subprocess.run(argv, capture_output=True, timeout=timeout, check=False)
        result.update(status='EXIT_ZERO' if p.returncode == 0 else 'NONZERO',
                      returncode=p.returncode,
                      stdout_sha256=hashlib.sha256(p.stdout).hexdigest(),
                      stderr_sha256=hashlib.sha256(p.stderr).hexdigest(),
                      stdout_bytes=len(p.stdout), stderr_bytes=len(p.stderr))
    except subprocess.TimeoutExpired:
        result['status'] = 'TIMEOUT'
    except OSError as exc:
        result['error'] = str(exc)
    result['seconds'] = time.perf_counter() - start
    return result


def benchmark(spec, repeats=5, timeout=120):
    validate(spec)
    if repeats < 3 or timeout <= 0:
        raise ValueError('require at least three repetitions and positive timeout')
    samples = {'isolated': [], 'full': []}
    for i in range(repeats):
        order = ('isolated', 'full') if i % 2 == 0 else ('full', 'isolated')
        for arm in order:
            samples[arm].append(run_one(spec[arm], timeout))
    complete = all(x['status'] == 'EXIT_ZERO' for rows in samples.values() for x in rows)
    medians = {k: statistics.median(x['seconds'] for x in rows) for k, rows in samples.items()} if complete else None
    return {'spec': spec, 'repeats': repeats, 'timeout_seconds': timeout,
            'host': platform.platform(), 'python': platform.python_version(),
            'samples': samples, 'median_seconds': medians,
            'status': 'COMMANDS_COMPLETED' if complete else 'INCOMPLETE',
            'application_acceptance': 'NOT_VERIFIED', 'savings_claim': 'NOT_ESTABLISHED',
            'memory_bytes': None, 'source_bytes_loaded': None,
            'measurement_scope': 'whole subprocess wall time including startup; network policy belongs to invoked harness'}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('spec', type=Path)
    p.add_argument('--repeats', type=int, default=5)
    p.add_argument('--timeout', type=float, default=120)
    p.add_argument('--output', type=Path, required=True)
    a = p.parse_args()
    receipt = benchmark(json.loads(a.spec.read_text()), a.repeats, a.timeout)
    a.output.write_text(json.dumps(receipt, indent=2) + '\n')
    return 0 if receipt['status'] == 'COMMANDS_COMPLETED' else 1


if __name__ == '__main__':
    sys.exit(main())
