"""Durable Koha metadata index. Search/detail requests never fetch metadata upstream."""
import re
import json
import unicodedata
import uuid
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.library_api.koha import KohaError
from .koha_client import KohaCatalogueClient, source_key, KohaSerializationError
from .models import KohaBook, KohaCatalogueState
from .ranking import vectors, ranked_books
from .normalization import text, safe_url
from .providers import ProviderConfigurationError

PAGE_SIZE = 10
PUBLIC_FIELDS = ('subtitle', 'abstract', 'notes', 'edition_statement', 'publication_place',
                 'publication_year', 'copyright_date', 'pages', 'material_size', 'series_title',
                 'collection_title', 'collection_volume', 'volume', 'item_type', 'language',
                 'subjects', 'isbn', 'issn', 'url', 'serial', 'timestamp')


def isbn_values(value):
    # Koha may combine several identifiers with spaces, qualifiers, or separators.
    return list(dict.fromkeys(match.group(0).strip() for match in re.finditer(
        r'(?:97[89][- ]?)?(?:\d[- ]?){9}[\dXx]', value or '',
    )))[:20]


def normalize_biblio(raw, source, generation):
    if not isinstance(raw, dict) or type(raw.get('biblio_id')) is not int or raw['biblio_id'] <= 0:
        raise KohaError('Koha returned an invalid bibliographic identifier.')
    title = text(raw.get('title'), 5000)
    metadata = {}
    for key in PUBLIC_FIELDS:
        value = raw.get(key)
        if isinstance(value, (str, int, bool)):
            metadata[key] = text(value, 12000) if isinstance(value, str) else value
        elif isinstance(value, list) and key in ('subjects', 'language'):
            metadata[key] = [text(item, 500) for item in value if isinstance(item, str)][:100]
    author = text(raw.get('author'), 5000)
    publisher = text(raw.get('publisher'), 2000)
    identifiers = isbn_values(metadata.get('isbn', ''))
    search_text = ' '.join([title, author, publisher] + [
        str(value) for key, value in metadata.items() if key not in ('url', 'timestamp')
    ] + [re.sub(r'[^\dXx]', '', value) for value in identifiers])
    return KohaBook(source=source, biblio_id=raw['biblio_id'], title=title,
                    sort_title=unicodedata.normalize('NFKC', title).casefold()[:250],
                    author=author, publisher=publisher, metadata=metadata,
                    search_text=search_text, active=bool(title) and not bool(raw.get('opac_suppressed')),
                    generation=generation, indexed_at=timezone.now())


def sync_catalogue(batch_size=1000, restart=False, progress=None, client=None):
    source, token = source_key(), uuid.uuid4().hex
    if not 1 <= batch_size <= 1000:
        raise ValueError('Batch size must be between 1 and 1000.')
    with transaction.atomic():
        KohaCatalogueState.objects.get_or_create(source=source)
        state = KohaCatalogueState.objects.select_for_update().get(source=source)
        now = timezone.now()
        if state.lease_until and state.lease_until > now:
            raise KohaError('A Koha catalogue import is already running.')
        resume = not restart and state.status in ('failed', 'syncing') and state.generation
        if not resume:
            state.generation, state.cursor, state.processed = uuid.uuid4().hex, 0, 0
        state.status, state.lease_token, state.error_code = 'syncing', token, ''
        state.lease_until, state.last_started_at = now + timedelta(minutes=3), now
        state.save()
    owned_client = client is None
    try:
        client = client or KohaCatalogueClient()
        while True:
            params = {
                '_per_page': batch_size, '_order_by': '+biblio_id',
                'q': json.dumps({'biblio_id': {'>': state.cursor}}),
            }
            try:
                raw = client.get('biblios', params=params)
            except KohaSerializationError:
                from .koha_marc import marc_biblios
                raw = marc_biblios(client.get('biblios', params=params, accept='application/marcxml+xml'))
            if not isinstance(raw, list):
                raise KohaError('Koha returned an invalid catalogue page.')
            if not raw:
                if not state.processed and KohaBook.objects.filter(source=source, active=True).exists():
                    raise KohaError('An unexpectedly empty Koha catalogue will not replace the saved index.')
                break
            books = [normalize_biblio(item, source, state.generation) for item in raw]
            ids = [book.biblio_id for book in books]
            if ids != sorted(set(ids)) or ids[0] <= state.cursor:
                raise KohaError('Koha did not honor catalogue cursor pagination.')
            with transaction.atomic():
                lease = KohaCatalogueState.objects.select_for_update().get(source=source)
                if lease.lease_token != token:
                    raise KohaError('Catalogue import lease changed.')
                KohaBook.objects.bulk_create(books, update_conflicts=True,
                    unique_fields=['source', 'biblio_id'], update_fields=[
                        'title', 'sort_title', 'author', 'publisher', 'metadata', 'search_text',
                        'active', 'generation', 'indexed_at',
                    ])
                KohaBook.objects.filter(source=source, biblio_id__in=ids).update(
                    **vectors())
                state.cursor, state.processed = ids[-1], state.processed + len(books)
                updated = KohaCatalogueState.objects.filter(source=source, lease_token=token).update(
                    cursor=state.cursor, processed=state.processed,
                    lease_until=timezone.now() + timedelta(minutes=3))
                if not updated:
                    raise KohaError('Catalogue import lease changed.')
            if progress:
                progress(state.processed, state.cursor)
        with transaction.atomic():
            lease = KohaCatalogueState.objects.select_for_update().get(source=source)
            if lease.lease_token != token:
                raise KohaError('Catalogue import lease changed.')
            # Retire deleted records only after a complete, successful scan.
            KohaBook.objects.filter(source=source).exclude(generation=state.generation).update(active=False)
            lease.status, lease.last_completed_at = 'ready', timezone.now()
            lease.lease_token, lease.lease_until, lease.error_code = '', None, ''
            lease.save()
        return KohaBook.objects.filter(source=source, active=True).count()
    except Exception:
        KohaCatalogueState.objects.filter(source=source, lease_token=token).update(
            status='failed', error_code='import_failed', lease_until=None, lease_token='')
        raise
    finally:
        if owned_client and client:
            client.close()


def book_data(book, detailed=False):
    meta = book.metadata
    isbns = isbn_values(meta.get('isbn', ''))
    year = meta.get('publication_year') or meta.get('copyright_date')
    result = {
        'id': f'koha:{book.biblio_id}', 'koha_id': book.biblio_id,
        'title': book.title, 'authors': [book.author] if book.author else [],
        'year': str(year) if year else None, 'publisher': book.publisher or None,
        'resource_type': 'Journal' if meta.get('serial') is True else 'Book',
        'category': 'journal' if meta.get('serial') is True else 'book',
        'source_title': meta.get('series_title') or None, 'isbns': isbns,
        'issns': [meta['issn']] if meta.get('issn') else [], 'doi': None,
        'description': meta.get('abstract') or meta.get('notes') or None,
        'full_text': None, 'in_holdings': None, 'holdings_notes': [],
        'availability_id': None, 'url': safe_url(meta.get('url')),
        'cover_url': f'/api/discovery/books/{book.biblio_id}/cover/?v=2' if isbns else None,
        'indexed_at': book.indexed_at.isoformat(), 'source': 'koha',
    }
    if detailed:
        result['details'] = {key: meta.get(key) for key in PUBLIC_FIELDS if key not in ('url', 'timestamp')}
        result['catalogue_updated_at'] = meta.get('timestamp')
    return result


def matching_books(query):
    return ranked_books(KohaBook.objects.filter(source=source_key(), active=True), query)


def local_search(query, page, page_size=PAGE_SIZE):
    state = KohaCatalogueState.objects.filter(source=source_key()).first()
    if not state or (not state.last_completed_at and not KohaBook.objects.filter(source=state.source, active=True).exists()):
        raise ProviderConfigurationError('The Koha catalogue has not been indexed yet.')
    matches = matching_books(query)
    total = matches.count()
    pages = min((total + page_size - 1) // page_size, 10000)
    return {'query': query, 'page': page, 'total': total,
            'results': [book_data(book) for book in matches[(page - 1) * page_size:page * page_size]],
            'pagination': {'current_page': page, 'total_pages': pages,
                           'has_next': page < pages, 'has_previous': page > 1},
            'meta': {'source': 'koha', 'cached': True, 'stale': state.status == 'failed',
                     'cached_at': state.last_completed_at.isoformat() if state.last_completed_at else None,
                     'cache_expires_at': None, 'indexed': True, 'index_complete': state.status == 'ready',
                     'syncing': state.status == 'syncing'}}
