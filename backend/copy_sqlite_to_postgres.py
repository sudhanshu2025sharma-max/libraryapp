#!/usr/bin/env python3
"""One-time, bounded copy into the dedicated library_app database."""
import os
import sqlite3
from datetime import date, datetime
from pathlib import Path

import psycopg
from psycopg import sql

source = Path(__file__).with_name("db.postgres-transfer.sqlite3")
if not source.is_file():
    raise SystemExit(f"Snapshot missing: {source}")

sqlite_db = sqlite3.connect(source)
tables = [
    row[0] for row in sqlite_db.execute(
        "SELECT name FROM sqlite_master WHERE type='table' "
        "AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'ebook_fts%' "
        "ORDER BY name"
    )
]
if not tables:
    raise SystemExit("No SQLite application tables found")

password = os.environ.get("DB_PASSWORD")
if not password:
    raise SystemExit("DB_PASSWORD is not set in this terminal")

def columns(table):
    return [row[1] for row in sqlite_db.execute(f'PRAGMA table_info("{table}")')]

def table_sql(table):
    return sql.Identifier("public", table)

def normalize(value):
    if isinstance(value, bool):
        return int(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    return value

with psycopg.connect(
    host="127.0.0.1", port=5432, dbname="library_app",
    user="library_app", password=password
) as pg:
    with pg.cursor() as cur:
        cur.execute("SELECT current_database(), current_user")
        if cur.fetchone() != ("library_app", "library_app"):
            raise RuntimeError("Connected to an unexpected PostgreSQL database or role")

        cur.execute("SELECT tablename FROM pg_tables WHERE schemaname='public'")
        target_tables = {row[0] for row in cur.fetchall()}
        if set(tables) != target_tables:
            raise RuntimeError(
                f"Schema differs. SQLite-only: {set(tables) - target_tables}; "
                f"PostgreSQL-only: {target_tables - set(tables)}"
            )

        for table in ("core_new_arrival", "library_ebook"):
            cur.execute(sql.SQL("SELECT count(*) FROM {}").format(table_sql(table)))
            if cur.fetchone()[0]:
                raise RuntimeError(f"{table} already has PostgreSQL data; refusing to replace it")

        # PostgreSQL migrations created metadata rows. Replace those rows with
        # the exact SQLite snapshot inside one transaction.
        cur.execute(
            sql.SQL("TRUNCATE {} RESTART IDENTITY CASCADE").format(
                sql.SQL(", ").join(table_sql(table) for table in tables)
            )
        )

        # Load parent tables before tables with foreign keys.
        pending = set(tables)
        order = []
        while pending:
            ready = sorted(
                table for table in pending
                if {
                    row[2] for row in sqlite_db.execute(
                        f'PRAGMA foreign_key_list("{table}")'
                    )
                }.isdisjoint(pending)
            )
            if not ready:
                raise RuntimeError(f"Could not resolve foreign-key order: {pending}")
            order.extend(ready)
            pending.difference_update(ready)

        for table in order:
            names = columns(table)
            cur.execute(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_schema='public' AND table_name=%s "
                "ORDER BY ordinal_position",
                (table,)
            )
            target_names = {row[0] for row in cur.fetchall()}
            if set(names) != target_names:
                raise RuntimeError(f"Column mismatch in {table}")

            cur.execute(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_schema='public' AND table_name=%s "
                "AND data_type='boolean'",
                (table,)
            )
            bool_columns = {row[0] for row in cur.fetchall()}
            statement = sql.SQL("COPY {} ({}) FROM STDIN").format(
                table_sql(table),
                sql.SQL(", ").join(sql.Identifier(name) for name in names),
            )
            count = 0
            with cur.copy(statement) as copy:
                for row in sqlite_db.execute(f'SELECT * FROM "{table}"'):
                    values = [
                        bool(value) if name in bool_columns and value is not None else value
                        for name, value in zip(names, row)
                    ]
                    copy.write_row(values)
                    count += 1
            print(f"Copied {table}: {count:,}", flush=True)

            if "id" in names:
                cur.execute(
                    "SELECT pg_get_serial_sequence(%s, 'id')",
                    (f"public.{table}",)
                )
                sequence = cur.fetchone()[0]
                if sequence:
                    cur.execute(
                        sql.SQL("SELECT max(id) FROM {}").format(table_sql(table))
                    )
                    maximum = cur.fetchone()[0]
                    cur.execute(
                        "SELECT setval(%s::regclass, %s, %s)",
                        (sequence, maximum or 1, maximum is not None)
                    )

        for table in tables:
            expected = sqlite_db.execute(
                f'SELECT count(*) FROM "{table}"'
            ).fetchone()[0]
            cur.execute(sql.SQL("SELECT count(*) FROM {}").format(table_sql(table)))
            actual = cur.fetchone()[0]
            if actual != expected:
                raise RuntimeError(f"Count mismatch {table}: {expected} vs {actual}")

        # Check every value in both large catalog tables before committing.
        for table in ("core_new_arrival", "library_ebook"):
            names = columns(table)
            selection = sql.SQL(", ").join(sql.Identifier(name) for name in names)
            query = sql.SQL("SELECT {} FROM {} ORDER BY id").format(
                selection, table_sql(table)
            )
            source_rows = sqlite_db.execute(f'SELECT * FROM "{table}" ORDER BY id')
            with pg.cursor(name=f"verify_{table}") as verification:
                verification.execute(query)
                checked = 0
                while True:
                    left = source_rows.fetchmany(1000)
                    right = verification.fetchmany(1000)
                    if len(left) != len(right):
                        raise RuntimeError(f"Row-count mismatch while verifying {table}")
                    if not left:
                        break
                    for a, b in zip(left, right):
                        if tuple(map(normalize, a)) != tuple(map(normalize, b)):
                            raise RuntimeError(
                                f"Content mismatch in {table}, SQLite id={a[names.index('id')]}"
                            )
                    checked += len(left)
                print(f"Verified all {checked:,} rows in {table}", flush=True)

print("PASS: transfer committed to library_app")
sqlite_db.close()
