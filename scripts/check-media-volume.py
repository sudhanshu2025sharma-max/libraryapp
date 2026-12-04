"""Refuse to start app media operations on an unmounted secondary volume."""
import os
from pathlib import Path
if not os.path.ismount('/data'):
    raise SystemExit('/data must be mounted before starting the library app.')
for path in ('/data/library-app/tmp', '/data/library-app/logs'):
    Path(path).mkdir(parents=True, exist_ok=True)
    if not os.access(path, os.W_OK):
        raise SystemExit(f'{path} must be writable by the application user.')
