"""Read-only footprint audit of the pinned GridAtlas composition; not a runtime benchmark."""
import argparse
import hashlib
import json
import posixpath
import re
import subprocess
import time
from pathlib import Path

COMMIT = '1059f8ca9ecc36242c2f55e29cc3a3cca754d004'
MANIFEST = 'atlas/v/202612020930/current.json'
GENERATION = '202612020930'


def audit(manifest, read):
    if manifest['generation'] != GENERATION:
        raise ValueError('wrong generation')
    cartridges = manifest['cartridges']
    ids = [entry['id'] for entry in cartridges]
    order = manifest['cartridge_order']
    if len(ids) != len(set(ids)) or len(order) != len(ids) or set(order) != set(ids):
        raise ValueError('invalid cartridge order or duplicate ID')
    groups = {'cartridges': cartridges, 'runtime_pins': manifest['runtime_dependency_pins']}
    unique = {}
    rows = []
    for group, entries in groups.items():
        for entry in entries:
            raw = entry['path']
            path = posixpath.normpath(posixpath.join(posixpath.dirname(MANIFEST), raw)) if group == 'cartridges' else posixpath.normpath(raw)
            if path in ('', '.', '..') or path.startswith(('/', '../')) or '\\' in path:
                raise ValueError('unsafe repository path: ' + path)
            expected = entry['sha256']
            if not re.fullmatch('[0-9a-f]{64}', expected):
                raise ValueError('invalid hash: ' + path)
            if path not in unique:
                data = read(path)
                unique[path] = (len(data), hashlib.sha256(data).hexdigest(), len(data.splitlines()))
            size, digest, lines = unique[path]
            if size != entry['bytes'] or digest != expected:
                raise ValueError('source identity mismatch: ' + path)
            rows.append(dict(group=group, id=entry.get('id'), path=path, bytes=size, sha256=digest, byte_lines=lines))
    return dict(status='verified_pins_only', generation=GENERATION, rows=rows,
                group_bytes={g:sum(r['bytes'] for r in rows if r['group']==g) for g in groups},
                unique_paths=len(unique), unique_bytes=sum(x[0] for x in unique.values()),
                unique_byte_lines=sum(x[2] for x in unique.values()),
                exclusions=['immutable shell', 'unpinned/transitive dependencies', 'datasets', 'historical generations', 'browser/network overhead'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--gridatlas', type=Path, required=True)
    args = parser.parse_args()
    started = time.perf_counter()
    def read(path):
        return subprocess.check_output(['git', '-C', str(args.gridatlas), 'show', COMMIT + ':' + path])
    result = audit(json.loads(read(MANIFEST)), read)
    result.update(commit=COMMIT, audit_seconds=time.perf_counter()-started)
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
