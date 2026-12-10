#!/usr/bin/env python3
"""Zip the extension folder for the Chrome Web Store.

The zip is byte-for-byte reproducible: files in a fixed order with a fixed date,
so anyone can rebuild it from this repo and get the same SHA-256 as the release.

Usage: python3 scripts/package.py            -> dist/inboxbar-<version>.zip
"""
import hashlib, json, os, sys, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'extension')
SKIP = {'.DS_Store'}
SKIP_EXT = {'.svg'}  # icon sources, not used by the extension at runtime

version = json.load(open(os.path.join(SRC, 'manifest.json')))['version']
os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
out = os.path.join(ROOT, 'dist', f'inboxbar-{version}.zip')

files = []
for base, _, names in os.walk(SRC):
    for n in names:
        if n in SKIP or os.path.splitext(n)[1] in SKIP_EXT:
            continue
        full = os.path.join(base, n)
        if os.path.relpath(full, SRC).startswith('_metadata'):  # made by Chrome when loaded unpacked
            continue
        files.append(os.path.relpath(full, SRC).replace(os.sep, '/'))

with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for rel in sorted(files):
        info = zipfile.ZipInfo(rel, date_time=(2026, 1, 1, 0, 0, 0))
        info.external_attr = 0o644 << 16
        info.compress_type = zipfile.ZIP_DEFLATED
        with open(os.path.join(SRC, rel), 'rb') as f:
            z.writestr(info, f.read(), compresslevel=9)

sha = hashlib.sha256(open(out, 'rb').read()).hexdigest()
print(f'{os.path.relpath(out, ROOT)}  {len(files)} files')
print(f'sha256 {sha}')
if '--sha-file' in sys.argv:
    open(out + '.sha256', 'w').write(f'{sha}  {os.path.basename(out)}\n')
