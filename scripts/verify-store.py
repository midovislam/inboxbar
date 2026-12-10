#!/usr/bin/env python3
"""Check that the Chrome Web Store version of Inboxbar is exactly the code in this repo.

It downloads the extension package straight from Google's own update server (the same
file Chrome installs), unpacks it, and compares every file with the extension folder.

Usage:
  python3 scripts/verify-store.py              # compare with this checkout
  git checkout v0.19.0 && python3 scripts/verify-store.py   # compare with a release

The store adds two things of its own, which are ignored: a "_metadata" folder with
Google's signatures, and an "update_url" line in manifest.json.
"""
import io, json, os, sys, urllib.request, zipfile, hashlib

EXTENSION_ID = os.environ.get('INBOXBAR_ID', 'gpfgphiokokkefekmckcjdchmjkhlieb')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'extension')

if 'REPLACE' in EXTENSION_ID:
    sys.exit('Set the store ID: INBOXBAR_ID=<id> python3 scripts/verify-store.py')

url = ('https://clients2.google.com/service/update2/crx?response=redirect'
       '&acceptformat=crx2,crx3&prodversion=140.0&x=id%3D' + EXTENSION_ID + '%26uc')
print('Downloading the store package from Google:', url)
crx = urllib.request.urlopen(url).read()

# A .crx file is a small signed header followed by an ordinary zip.
start = crx.find(b'PK\x03\x04')
store = zipfile.ZipFile(io.BytesIO(crx[start:]))

def norm_manifest(data):
    m = json.loads(data)
    m.pop('update_url', None)
    m.pop('key', None)
    return json.dumps(m, sort_keys=True).encode()

store_files = {n: store.read(n) for n in store.namelist()
               if not n.endswith('/') and not n.startswith('_metadata/')}
repo_files = {}
for base, _, names in os.walk(SRC):
    for n in names:
        if n == '.DS_Store' or n.endswith('.svg'):
            continue
        full = os.path.join(base, n)
        rel = os.path.relpath(full, SRC).replace(os.sep, '/')
        if rel.startswith('_metadata/'):  # made by Chrome when the folder is loaded unpacked
            continue
        repo_files[os.path.relpath(full, SRC).replace(os.sep, '/')] = open(full, 'rb').read()

problems = []
for name in sorted(set(store_files) | set(repo_files)):
    a, b = store_files.get(name), repo_files.get(name)
    if a is None: problems.append(f'only in this repo: {name}')
    elif b is None: problems.append(f'only in the store version: {name}')
    else:
        if name == 'manifest.json':
            a, b = norm_manifest(a), norm_manifest(b)
        if a != b: problems.append(f'different: {name}')

version = json.loads(store_files.get('manifest.json', b'{}')).get('version', '?')
print(f'Store version {version}: {len(store_files)} files checked.')
if problems:
    print('\n'.join(problems))
    sys.exit('NOT the same as this code.')
for name in sorted(store_files):
    print(f'  same  {hashlib.sha256(repo_files[name]).hexdigest()[:12]}  {name}')
print('Every file is identical to this repo. What you install is exactly this code.')
