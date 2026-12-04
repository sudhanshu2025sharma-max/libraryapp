from django.db import migrations

from apps.library_api.ebook_index import CREATE_FTS, create_triggers, drop_triggers


def create_search(apps, schema_editor):
    if schema_editor.connection.vendor != 'sqlite':
        return
    with schema_editor.connection.cursor() as cursor:
        cursor.execute(CREATE_FTS)
        cursor.execute("INSERT INTO ebook_fts(ebook_fts) VALUES ('rebuild')")
        create_triggers(cursor)


def drop_search(apps, schema_editor):
    if schema_editor.connection.vendor != 'sqlite':
        return
    with schema_editor.connection.cursor() as cursor:
        drop_triggers(cursor)
        cursor.execute('DROP TABLE IF EXISTS ebook_fts')


class Migration(migrations.Migration):
    dependencies = [('library_api', '0002_ebooks')]
    operations = [migrations.RunPython(create_search, drop_search)]
