"""Import OpenAlex fields, topics and keywords without touching user selections."""
import hashlib
import json
import os
from pathlib import Path
import requests
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from apps.accounts.models import AcademicTerm
from apps.accounts.interest_search import AREA_ALIASES

DATA = Path(__file__).resolve().parents[2] / 'data'


def keyword_labels(values):
    if isinstance(values, str):
        values = values.split(';')
    if not isinstance(values, list):
        raise ValueError('Topic keywords must be a list or semicolon-separated string.')
    labels = []
    for value in values:
        label = value.get('display_name', '') if isinstance(value, dict) else value
        if isinstance(label, str) and label.strip() and label.strip() not in labels:
            labels.append(label.strip())
    return labels


def normalize_topics(rows):
    if not isinstance(rows, list) or not rows:
        raise ValueError('The vocabulary must contain a non-empty list of topics.')
    output, seen, fields = [], set(), {}
    for row in rows:
        identifier = str(row['id']).rsplit('/', 1)[-1]
        if not identifier.startswith('T') or not identifier[1:].isdigit() or identifier in seen:
            raise ValueError('Invalid or duplicate OpenAlex topic ID.')
        seen.add(identifier)
        field = row['field']
        field_id = str(field['id']).rstrip('/').rsplit('/', 1)[-1]
        label = row['display_name'].strip()
        field_label = field['display_name'].strip()
        if not field_id.isdigit() or not label or not field_label or max(len(label), len(field_label)) > 300:
            raise ValueError('Invalid field or topic label.')
        if field_id in fields and fields[field_id] != field_label:
            raise ValueError('Inconsistent field labels.')
        fields[field_id] = field_label
        keywords = keyword_labels(row.get('keywords', []))
        output.append({'id': identifier, 'label': label, 'parent_id': 'fields/' + field_id,
                       'description': str(row.get('description') or ''), 'keywords': keywords,
                       'hierarchy': {key: row.get(key, {}) for key in ('domain', 'field', 'subfield')}})
    return fields, output


class Command(BaseCommand):
    help = 'Store OpenAlex subjects, research topics, descriptions and keywords locally.'

    def add_arguments(self, parser):
        parser.add_argument('--file', type=Path, help='Import a JSON list of OpenAlex Topic objects.')
        parser.add_argument('--api', action='store_true', help='Fetch the current API instead of the bundled official snapshot.')

    def handle(self, *args, **options):
        if options['file'] and options['api']:
            raise CommandError('Choose --file or --api.')
        try:
            if options['api']:
                rows, cursor, visited = [], '*', set()
                while cursor:
                    if cursor in visited:
                        raise ValueError('OpenAlex repeated its pagination cursor.')
                    visited.add(cursor)
                    params = {'per-page': 200, 'cursor': cursor}
                    if os.getenv('OPENALEX_API_KEY'):
                        params['api_key'] = os.environ['OPENALEX_API_KEY']
                    response = requests.get('https://api.openalex.org/topics', params=params, timeout=45)
                    if not response.ok:
                        raise CommandError(f'OpenAlex returned HTTP {response.status_code}; use the bundled snapshot or configure OPENALEX_API_KEY.')
                    page = response.json()
                    rows.extend(page['results'])
                    cursor = page.get('meta', {}).get('next_cursor')
                payload = json.dumps(rows).encode()
                source = 'https://api.openalex.org/topics'
            else:
                path = options['file'] or DATA / 'openalex-topics.json'
                payload = path.read_bytes()
                rows = json.loads(payload)
                source = str(path) if options['file'] else (DATA / 'openalex-source.txt').read_text().strip()
            fields, topics = normalize_topics(rows)
        except (OSError, ValueError, KeyError, TypeError, requests.RequestException) as exc:
            raise CommandError('Could not load a valid OpenAlex vocabulary; existing data was preserved.') from exc
        provenance = {'source': source, 'sha256': hashlib.sha256(payload).hexdigest()}
        with transaction.atomic():
            for identifier, label in fields.items():
                AcademicTerm.objects.update_or_create(pk='fields/' + identifier, defaults={
                    'kind': 'subject', 'label': label, 'keywords': [], 'active': True,
                    'provenance': provenance})
            areas = {}
            for topic in topics:
                subfield = topic['hierarchy'].get('subfield') or {}
                if subfield.get('id') and subfield.get('display_name'):
                    area_id = str(subfield['id']).rstrip('/').rsplit('/', 1)[-1]
                    areas[area_id] = (subfield, topic['parent_id'])
            for area_id, (subfield, parent_id) in areas.items():
                AcademicTerm.objects.update_or_create(pk='subfields/' + area_id, defaults={
                    'kind': 'area', 'label': subfield['display_name'], 'parent_id': parent_id,
                    'keywords': AREA_ALIASES.get(area_id, []), 'active': True,
                    'provenance': {**provenance, 'subfield': subfield}})
            for topic in topics:
                hierarchy = topic.pop('hierarchy')
                AcademicTerm.objects.update_or_create(pk=topic.pop('id'), defaults={
                    **topic, 'kind': 'topic', 'active': True,
                    'provenance': {**provenance, **hierarchy}})
        # Presentation defaults never overwrite librarian edits.
        for identifier, label, aliases in [
            ('T10181','Natural language processing',['NLP','Language processing']),
            ('T10048','Particle physics',['High energy physics']),
            ('T10360','Fluid dynamics',['Turbulent flows','Fluid mechanics']),
            ('T10317','Database systems',['Databases','Database queries']),
            ('T11166','Analytic number theory',['Number theory']),
            ('T12549','Object detection',['Image detection']),
        ]:
            AcademicTerm.objects.filter(pk=identifier, display_name='').update(display_name=label, aliases=aliases)
        self.stdout.write(self.style.SUCCESS(f'Stored {len(fields)} subjects and {len(topics)} research topics with keywords, plus {len(areas)} research areas.'))
