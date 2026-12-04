"""Extract only core_new_arrival from the website's PostgreSQL text dump."""

from datetime import date
from mmap import ACCESS_READ, mmap
from pathlib import Path
from time import time

from django.core.cache import cache
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.library_api.models import NewArrival

COPY_PREFIX = b'COPY public.core_new_arrival ('
TEXT_FIELDS = (
    'title', 'author', 'publisher', 'isbn', 'cover_image', 'call_number',
    'category', 'opac_link', 'barcode', 'edition', 'full_call_number',
    'general_note', 'index_info', 'location', 'physical_desc',
    'place_of_publication', 'publisher_url', 'series', 'subject',
    'suggested_by', 'opac_url',
)


def decode_copy_field(raw):
    if raw == b'\\N':
        return None
    result = bytearray()
    escapes = {ord('b'): 8, ord('f'): 12, ord('n'): 10, ord('r'): 13, ord('t'): 9, ord('v'): 11}
    index = 0
    while index < len(raw):
        char = raw[index]
        if char != 92 or index + 1 == len(raw):
            result.append(char)
            index += 1
            continue
        index += 1
        char = raw[index]
        if char in escapes:
            result.append(escapes[char])
        elif char == ord('x') and index + 2 < len(raw):
            result.append(int(raw[index + 1:index + 3], 16))
            index += 2
        elif ord('0') <= char <= ord('7'):
            end = index + 1
            while end < min(index + 3, len(raw)) and ord('0') <= raw[end] <= ord('7'):
                end += 1
            result.append(int(raw[index:end], 8))
            index = end - 1
        else:
            result.append(char)
        index += 1
    return result.decode('utf-8')


def parse_record(columns, line):
    values = line.rstrip(b'\r\n').split(b'\t')
    if len(values) != len(columns):
        raise CommandError(f'Expected {len(columns)} columns, found {len(values)} in a new-arrivals row.')
    row = dict(zip(columns, (decode_copy_field(value) for value in values)))
    data = {name: row.get(name) or '' for name in TEXT_FIELDS}
    data.update({
        'id': int(row['id']),
        'publication_year': int(row['publication_year']) if row.get('publication_year') else None,
        'arrival_date': date.fromisoformat(row['arrival_date']) if row.get('arrival_date') else None,
        'is_active': row.get('is_active') == 't',
        'show_on_homepage': row.get('show_on_homepage') == 't',
        'display_order': int(row.get('order') or 0),
    })
    return NewArrival(**data)


def extract_records(source):
    with source.open('rb') as stream:
        with mmap(stream.fileno(), 0, access=ACCESS_READ) as dump:
            offset = dump.find(COPY_PREFIX)
            if offset < 0:
                raise CommandError('core_new_arrival COPY block was not found in the supplied dump.')
            dump.seek(offset)
            header = dump.readline().decode('utf-8')
            columns = [part.strip().strip('"') for part in header.split('(', 1)[1].split(') FROM stdin;', 1)[0].split(',')]
            records = []
            while True:
                line = dump.readline()
                if not line:
                    raise CommandError('The core_new_arrival COPY block ended unexpectedly.')
                if line.rstrip(b'\r\n') == b'\\.':
                    break
                records.append(parse_record(columns, line))
            return records


class Command(BaseCommand):
    help = 'Import only core_new_arrival from website_database.sql into the local SQLite database.'

    def add_arguments(self, parser):
        parser.add_argument('--source', type=Path, default=Path(__file__).resolve().parents[4] / 'website_database.sql')

    def handle(self, *args, **options):
        source = options['source']
        if not source.is_file():
            raise CommandError(f'Dump file not found: {source}')
        records = extract_records(source)
        with transaction.atomic():
            NewArrival.objects.all().delete()
            NewArrival.objects.bulk_create(records, batch_size=100)
        cache.set('new_arrivals_version', str(time()), None)
        self.stdout.write(self.style.SUCCESS(f'Imported {len(records)} new arrivals into local SQLite.'))
