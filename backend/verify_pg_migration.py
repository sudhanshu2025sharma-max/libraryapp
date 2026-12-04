#!/usr/bin/env python3
"""Read-only comparison of the app's SQLite database and PostgreSQL database."""
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

sqlite_path = Path(__file__).with_name("db.sqlite3")
if not sqlite_path.is_file():
    sys.exit(f"FAIL: SQLite source missing: {sqlite_path}")

def pg(sql):
    result = subprocess.run(
        ["psql", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", sql],
        text=True, capture_output=True
    )
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or "psql failed")
    return result.stdout.splitlines()

try:
    identity = pg("SELECT current_database() || ' / ' || current_user")
except (FileNotFoundError, RuntimeError) as exc:
    sys.exit(f"FAIL: PostgreSQL connection: {exc}")

print("PostgreSQL:", identity[0])
con = sqlite3.connect(f"file:{sqlite_path}?mode=ro", uri=True)
con.row_factory = sqlite3.Row

tables = [
    row[0] for row in con.execute(
        "SELECT name FROM sqlite_master WHERE type='table' "
        "AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'ebook_fts%' "
        "ORDER BY name"
    )
]
pg_tables = set(pg("SELECT tablename FROM pg_tables WHERE schemaname='public'"))
failed = False

for table in tables:
    sqlite_count = con.execute(f'SELECT count(*) FROM "{table}"').fetchone()[0]
    if table not in pg_tables:
        print(f"FAIL {table}: absent from PostgreSQL; SQLite={sqlite_count}")
        failed = True
        continue
    pg_count = int(pg(f'SELECT count(*) FROM public."{table}"')[0])
    match = sqlite_count == pg_count
    print(f'{"PASS" if match else "FAIL"} {table}: SQLite={sqlite_count}, PostgreSQL={pg_count}')
    failed |= not match

if "django_migrations" in tables and "django_migrations" in pg_tables:
    source = set(con.execute("SELECT app, name FROM django_migrations"))
    target = {
        tuple(line.split("|", 1))
        for line in pg("SELECT app || '|' || name FROM public.django_migrations")
    }
    match = source == target
    print(f'{"PASS" if match else "FAIL"} Django migration records: '
          f'SQLite={len(source)}, PostgreSQL={len(target)}')
    if not match:
        print("  Missing in PostgreSQL:", sorted(source - target)[:10])
        print("  Extra in PostgreSQL:", sorted(target - source)[:10])
    failed |= not match

# Compare every column of every catalog row, streaming one row at a time.
for table, boolean_columns in (
    ("core_new_arrival", {"is_active", "show_on_homepage"}),
    ("library_ebook", {"is_active"}),
):
    if table not in tables or table not in pg_tables:
        continue
    print(f"Comparing all rows and columns in {table}...")
    query = f'SELECT row_to_json(t) FROM (SELECT * FROM public."{table}" ORDER BY id) t'
    with tempfile.TemporaryFile(mode="w+t") as errors:
        process = subprocess.Popen(
            ["psql", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", query],
            stdout=subprocess.PIPE, stderr=errors, text=True
        )
        mismatch = None
        source_rows = con.execute(f'SELECT * FROM "{table}" ORDER BY id')
        for number, source_row in enumerate(source_rows, 1):
            line = process.stdout.readline()
            if not line:
                mismatch = f"PostgreSQL ended before SQLite row {number}"
                break
            target_row = json.loads(line)
            source_data = dict(source_row)
            for column in boolean_columns:
                if column in source_data and source_data[column] is not None:
                    source_data[column] = bool(source_data[column])
            if source_data != target_row:
                columns = sorted(
                    key for key in source_data.keys() | target_row.keys()
                    if source_data.get(key) != target_row.get(key)
                )
                mismatch = f"row {number}, id={source_data.get('id')}, differing columns={columns}"
                break
        if mismatch is None and process.stdout.readline():
            mismatch = "PostgreSQL has extra rows"
        if mismatch:
            process.terminate()
        process.stdout.close()
        process.wait()
        if process.returncode and not mismatch:
            errors.seek(0)
            mismatch = errors.read().strip() or f"psql exited {process.returncode}"
        print(f'{"FAIL" if mismatch else "PASS"} {table} full content'
              + (f": {mismatch}" if mismatch else ""))
        failed |= bool(mismatch)

con.close()
print("RESULT:", "INCOMPLETE — do not switch the app yet" if failed else
      "PASS — checked tables, counts, migrations, and catalog content")
sys.exit(1 if failed else 0)
