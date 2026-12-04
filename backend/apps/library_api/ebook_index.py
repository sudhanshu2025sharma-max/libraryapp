"""SQLite full-text index for the local e-book catalog."""

CREATE_FTS = """
CREATE VIRTUAL TABLE IF NOT EXISTS ebook_fts USING fts5(
    title, author, publisher, subject, isbn_normalized,
    content='library_ebook', content_rowid='id'
)
"""

CREATE_TRIGGERS = (
    """CREATE TRIGGER IF NOT EXISTS ebook_ai AFTER INSERT ON library_ebook BEGIN
        INSERT INTO ebook_fts(rowid, title, author, publisher, subject, isbn_normalized)
        VALUES (new.id, new.title, new.author, new.publisher, new.subject, new.isbn_normalized);
    END""",
    """CREATE TRIGGER IF NOT EXISTS ebook_ad AFTER DELETE ON library_ebook BEGIN
        INSERT INTO ebook_fts(ebook_fts, rowid, title, author, publisher, subject, isbn_normalized)
        VALUES ('delete', old.id, old.title, old.author, old.publisher, old.subject, old.isbn_normalized);
    END""",
    """CREATE TRIGGER IF NOT EXISTS ebook_au AFTER UPDATE ON library_ebook BEGIN
        INSERT INTO ebook_fts(ebook_fts, rowid, title, author, publisher, subject, isbn_normalized)
        VALUES ('delete', old.id, old.title, old.author, old.publisher, old.subject, old.isbn_normalized);
        INSERT INTO ebook_fts(rowid, title, author, publisher, subject, isbn_normalized)
        VALUES (new.id, new.title, new.author, new.publisher, new.subject, new.isbn_normalized);
    END""",
)


def drop_triggers(cursor):
    for name in ('ebook_ai', 'ebook_ad', 'ebook_au'):
        cursor.execute(f'DROP TRIGGER IF EXISTS {name}')


def create_triggers(cursor):
    for statement in CREATE_TRIGGERS:
        cursor.execute(statement)
