"""Marks the offline copy with its version and the fingerprint of every file in it.

GitHub can serve a file from before the update for some minutes after publishing. With
the fingerprints, a phone refuses a mix of old and new files.

Usage: python3 publish/stamp.py <app folder> <version>
"""

import base64
import hashlib
import json
import pathlib
import re
import sys


def replace_once(text, old, new):
    if text.count(old) != 1:
        sys.exit(f'{old!r} should be in sw.js exactly once')
    return text.replace(old, new)


app, version = pathlib.Path(sys.argv[1]), sys.argv[2]
worker = app / 'sw.js'
text = worker.read_text(encoding='utf-8')

files = re.findall(r"'([^']+)'", re.search(r'const FILES = \[([^\]]*)\]', text)[1])
fingerprints = {}
for file in files:
    content = (app / ('index.html' if file == './' else file)).read_bytes()
    fingerprints[file] = 'sha256-' + base64.b64encode(hashlib.sha256(content).digest()).decode()

text = replace_once(text, "const VERSION = 'dev';", f"const VERSION = '{version}';")
text = replace_once(text, 'const FINGERPRINTS = {};', f'const FINGERPRINTS = {json.dumps(fingerprints)};')
worker.write_text(text, encoding='utf-8', newline='\n')
print(f'Stamped {len(files)} files as {version}')
