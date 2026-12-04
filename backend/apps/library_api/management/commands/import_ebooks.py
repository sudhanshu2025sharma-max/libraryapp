"""Stream only resources_ebook from the PostgreSQL website dump into local SQLite."""

import html
import re
from collections import Counter
from mmap import ACCESS_READ, mmap
from pathlib import Path
from time import time_ns

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.utils.html import strip_tags

from apps.library_api.ebook_index import create_triggers, drop_triggers
from apps.library_api.management.commands.import_new_arrivals import decode_copy_field
from apps.library_api.models import Ebook, EbookSubject

COPY_PREFIX = b'COPY public.resources_ebook ('
ISBN_PART = re.compile(r'[0-9Xx-]{10,25}')


def clean_isbn(value):
    for candidate in ISBN_PART.findall(value or ''):
        normalized = re.sub(r'[^0-9X]', '', candidate.upper())
        if len(normalized) in (10, 13):
            return normalized
    return ''


def decode(raw):
    if b'\\' not in raw:
        return raw.decode('utf-8')
    return decode_copy_field(raw) or ''


def records(source):
    with source.open('rb') as stream, mmap(stream.fileno(), 0, access=ACCESS_READ) as dump:
        offset = dump.find(COPY_PREFIX)
        if offset < 0:
            raise CommandError('resources_ebook COPY block was not found.')
        dump.seek(offset)
        header = dump.readline().decode('utf-8')
        names = [name.strip() for name in header.split('(', 1)[1].split(') FROM stdin;', 1)[0].split(',')]
        positions = {name: names.index(name) for name in (
            'id', 'title', 'author', 'publisher', 'subject', 'volume_edition', 'year',
            'isbn', 'url', 'is_active',
        )}
        while True:
            line = dump.readline()
            if not line:
                raise CommandError('The resources_ebook COPY block ended unexpectedly.')
            if line.rstrip(b'\r\n') == b'\\.':
                break
            fields = line.rstrip(b'\r\n').split(b'\t')
            if len(fields) != len(names):
                raise CommandError(f'Expected {len(names)} fields, found {len(fields)}.')
            value = lambda name: decode(fields[positions[name]]) if fields[positions[name]] != b'\\N' else ''
            title = html.unescape(strip_tags(value('title'))).strip()
            isbn = value('isbn')
            letter = title[:1].upper()
            yield Ebook(
                id=int(value('id')), title=title, sort_title=title.casefold(),
                first_letter=letter if letter.isascii() and letter.isalpha() else '#',
                author=value('author'), publisher=value('publisher'), subject=value('subject'),
                volume_edition=value('volume_edition'), year=value('year'), isbn=isbn,
                isbn_normalized=clean_isbn(isbn), url=value('url'),
                is_active=value('is_active') == 't',
            )


class Command(BaseCommand):
    help = 'Import only resources_ebook into local SQLite in bounded batches.'

    def add_arguments(self, parser):
        parser.add_argument('--source', type=Path, default=Path(__file__).resolve().parents[4] / 'website_database.sql')

    def handle(self, *args, **options):
        if connection.vendor != 'sqlite':
            raise CommandError('This importer is for the prototype SQLite database only.')
        source = options['source']
        if not source.is_file():
            raise CommandError(f'Dump file not found: {source}')
        batch = []
        subjects = Counter()
        count = 0
        with transaction.atomic():
            with connection.cursor() as cursor:
                drop_triggers(cursor)
            Ebook.objects.all().delete()
            EbookSubject.objects.all().delete()
            for item in records(source):
                batch.append(item)
                count += 1
                if item.is_active:
                    for subject in re.split(r'[,;]', item.subject):
                        subject = subject.strip()
                        if subject and len(subject) <= 200:
                            subjects[subject] += 1
                if len(batch) >= 500:
                    Ebook.objects.bulk_create(batch, batch_size=500)
                    batch.clear()
                    if count % 25000 == 0:
                        self.stdout.write(f'Imported {count:,} e-books…')
            if batch:
                Ebook.objects.bulk_create(batch, batch_size=500)
            EbookSubject.objects.bulk_create(
                [EbookSubject(name=name, book_count=amount) for name, amount in subjects.items()],
                batch_size=500,
            )
            with connection.cursor() as cursor:
                cursor.execute("INSERT INTO ebook_fts(ebook_fts) VALUES ('rebuild')")
                create_triggers(cursor)
        (Path(__file__).resolve().parents[3] / 'ebook_catalog.version').write_text(str(time_ns()))
        self.stdout.write(self.style.SUCCESS(f'Imported {count:,} e-books and {len(subjects):,} subjects into local SQLite.'))
