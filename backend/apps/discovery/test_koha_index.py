import copy
import json
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from unittest.mock import MagicMock, patch

from django.core.cache import cache
from django.db import close_old_connections, connection
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone

from apps.library_api.koha import KohaError
from .koha_availability import book_availability
from .koha_client import source_key
from .koha_client import KohaSerializationError
from .koha_marc import marc_biblios
from .koha_index import book_data, local_search, sync_catalogue
from .models import KohaBook, KohaCatalogueState

RECORDS = [
    {'biblio_id': 1, 'title': 'Learning Python', 'author': 'Ada Reader',
     'publisher': 'Academic Press', 'publication_year': '2025', 'isbn': '978-0-262-04630-5',
     'edition_statement': 'Second edition', 'abstract': 'A programming introduction',
     'opac_suppressed': False, 'timestamp': '2026-11-25T09:00:00+05:30',
     'internal_notes': 'must-not-be-exposed'},
    {'biblio_id': 2, 'title': 'Optics and holography', 'author': 'A. Scientist',
     'publisher': 'Science Press', 'copyright_date': 1973},
    {'biblio_id': 3, 'title': 'Hidden Python', 'opac_suppressed': True},
]


class FakeCatalogue:
    def __init__(self, records=None, fail_at=None):
        self.records = copy.deepcopy(RECORDS if records is None else records)
        self.calls = []
        self.fail_at = fail_at

    def get(self, path, params=None):
        self.calls.append((path, params))
        if self.fail_at == len(self.calls):
            raise KohaError('Test outage')
        cursor = json.loads(params['q'])['biblio_id']['>']
        return [r for r in self.records if r['biblio_id'] > cursor][:params['_per_page']]


ENV = {'KOHA_BASE_URL': 'http://koha.example.test', 'koha_client_id': 'index-tests'}


@override_settings(DISCOVERY_PROVIDER='koha', DISCOVERY_REDIS_URL='', DISCOVERY_TRUSTED_PROXIES=[])
@patch.dict(os.environ, ENV)
class KohaIndexTests(TestCase):
    def setUp(self):
        cache.clear()

    def populate(self, records=None):
        client = FakeCatalogue(records)
        count = sync_catalogue(batch_size=2, client=client)
        return count, client

    def test_full_import_uses_cursor_and_builds_index_without_exposing_suppressed_records(self):
        count, client = self.populate()
        self.assertEqual(count, 2)
        self.assertEqual(len(client.calls), 3)
        self.assertEqual(json.loads(client.calls[1][1]['q']), {'biblio_id': {'>': 2}})
        self.assertEqual(KohaCatalogueState.objects.get().status, 'ready')
        self.assertIsNotNone(KohaBook.objects.get(biblio_id=1).search_vector)
        self.assertEqual(local_search('Python', 1)['total'], 1)
        self.assertEqual(local_search('Hidden', 1)['total'], 0)

    @patch('apps.discovery.koha_client.KohaCatalogueClient.get', side_effect=AssertionError('No metadata HTTP expected'))
    def test_repeat_search_and_detail_are_database_only(self, get):
        self.populate()
        for _ in range(3):
            result = self.client.get('/api/discovery/search/?q=python').json()
            self.assertEqual(result['meta']['source'], 'koha')
            self.assertEqual(result['results'][0]['koha_id'], 1)
            detail = self.client.get('/api/discovery/books/1/').json()
            self.assertEqual(detail['details']['edition_statement'], 'Second edition')
            self.assertEqual(detail['title'], 'Learning Python')
            self.assertNotIn('must-not-be-exposed', json.dumps(detail))
        get.assert_not_called()

    def test_fulltext_prefix_author_publisher_isbn_and_empty_search(self):
        self.populate()
        for query in ('pyth', 'ADA', 'Academic', '9780262046305', 'programming', 'Learning Python'):
            self.assertEqual(local_search(query, 1)['results'][0]['koha_id'], 1)
        self.assertEqual(local_search('unmatched', 1)['total'], 0)
        self.assertEqual(local_search('!!', 1)['total'], 0)

    def test_title_relevance_excludes_incidental_body_matches_and_prefix_noise(self):
        self.populate([
            {'biblio_id': 1, 'title': 'Advanced engineering', 'abstract': 'Python Python Python'},
            {'biblio_id': 2, 'title': 'Python programming'},
            {'biblio_id': 3, 'title': 'Python'},
            {'biblio_id': 4, 'title': 'Pythonic design'},
            {'biblio_id': 5, 'title': 'Programming with Python'},
        ])
        results = local_search('Python', 1)['results']
        self.assertEqual(results[0]['koha_id'], 3)
        self.assertEqual({r['koha_id'] for r in results}, {2, 3, 5})
        self.assertEqual(local_search('Python programming', 1)['results'][0]['koha_id'], 2)
        self.assertEqual(local_search('pyth', 1)['total'], 4)
        self.assertEqual(local_search('Python nonexistent', 1)['total'], 0)

    @patch('apps.discovery.covers.catalogue_cover')
    def test_covers_resolve_only_visible_books_and_use_normalized_isbn(self, cover):
        from rest_framework.response import Response
        cover.return_value = Response({'cover': 'mock'})
        self.populate()
        result = self.client.get('/api/discovery/books/1/cover/')
        self.assertEqual(result.status_code, 200)
        cover.assert_called_once_with(['978-0-262-04630-5'])
        self.assertEqual(self.client.get('/api/discovery/books/2/cover/').status_code, 404)
        self.assertEqual(self.client.get('/api/discovery/books/3/cover/').status_code, 404)
        self.assertEqual(self.client.get('/api/discovery/books/999/cover/').status_code, 404)
        self.assertEqual(cover.call_count, 1)

    def test_pagination_has_deterministic_order_and_never_calls_koha(self):
        self.populate([{'biblio_id': i, 'title': f'Python volume {i:02}'} for i in range(1, 13)])
        first, second = local_search('Python', 1), local_search('Python', 2)
        self.assertEqual(first['total'], 12)
        self.assertEqual(len(first['results']), 10)
        self.assertTrue(first['pagination']['has_next'])
        self.assertEqual(len(second['results']), 2)
        self.assertFalse(second['pagination']['has_next'])
        self.assertEqual(self.client.get('/api/discovery/search/?q=python&page=0').status_code, 400)

    def test_initial_empty_catalogue_is_a_successful_empty_index(self):
        self.populate([])
        response = self.client.get('/api/discovery/search/?q=python')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['results'], [])

    def test_not_yet_indexed_is_unavailable_not_false_empty_success(self):
        self.assertEqual(self.client.get('/api/discovery/search/?q=python').status_code, 503)

    def test_metadata_update_does_not_duplicate_books_or_erase_copy_cache(self):
        self.populate()
        KohaBook.objects.filter(biblio_id=1).update(availability={'status': 'available'})
        updated = copy.deepcopy(RECORDS)
        updated[0]['title'] = 'Advanced Python'
        self.populate(updated)
        self.assertEqual(KohaBook.objects.count(), 3)
        book = KohaBook.objects.get(biblio_id=1)
        self.assertEqual(book.title, 'Advanced Python')
        self.assertEqual(book.availability, {'status': 'available'})

    def test_failed_refresh_preserves_index_and_resumes_after_checkpoint(self):
        self.populate()
        incoming = [RECORDS[0], {'biblio_id': 4, 'title': 'New Python'}]
        with self.assertRaises(KohaError):
            sync_catalogue(batch_size=1, client=FakeCatalogue(incoming, fail_at=2))
        state = KohaCatalogueState.objects.get()
        self.assertEqual(state.status, 'failed')
        self.assertEqual(state.cursor, 1)
        self.assertTrue(KohaBook.objects.get(biblio_id=2).active)
        self.assertTrue(local_search('Python', 1)['meta']['stale'])
        resume = FakeCatalogue(incoming)
        sync_catalogue(batch_size=1, client=resume)
        self.assertEqual(json.loads(resume.calls[0][1]['q'])['biblio_id']['>'], 1)
        self.assertFalse(KohaBook.objects.get(biblio_id=2).active)
        self.assertEqual(local_search('Python', 1)['total'], 2)

    def test_unexpected_empty_upstream_does_not_hide_existing_catalogue(self):
        self.populate()
        with self.assertRaises(KohaError):
            sync_catalogue(client=FakeCatalogue([]))
        self.assertEqual(local_search('Python', 1)['total'], 1)

    def test_non_advancing_upstream_pagination_is_rejected(self):
        client = MagicMock()
        client.get.return_value = [RECORDS[0]]
        with self.assertRaises(KohaError):
            sync_catalogue(batch_size=1, client=client)
        self.assertEqual(client.get.call_count, 2)
        self.assertEqual(KohaCatalogueState.objects.get().status, 'failed')

    def test_json_serialization_failure_imports_supported_marc_representation(self):
        marc = b'''<collection xmlns="http://www.loc.gov/MARC21/slim"><record>
          <datafield tag="999"><subfield code="c">10</subfield></datafield>
          <datafield tag="245"><subfield code="a">Python from MARC</subfield></datafield>
          <datafield tag="100"><subfield code="a">Ada Reader</subfield></datafield>
          <datafield tag="650"><subfield code="a">Programming</subfield></datafield>
          <datafield tag="020"><subfield code="a">9780262046305</subfield></datafield>
        </record></collection>'''
        client = MagicMock()
        client.get.side_effect = [KohaSerializationError('JSON error'), marc, []]
        self.assertEqual(sync_catalogue(client=client), 1)
        self.assertEqual(client.get.call_args_list[1].kwargs['accept'], 'application/marcxml+xml')
        self.assertEqual(local_search('Programming', 1)['results'][0]['koha_id'], 10)
        self.assertEqual(self.client.get('/api/discovery/books/10/').json()['title'], 'Python from MARC')

    def test_marc_suppression_is_preserved_and_unverified_id_is_rejected(self):
        marc = b'''<record xmlns="http://www.loc.gov/MARC21/slim">
          <datafield tag="999"><subfield code="c">10</subfield></datafield>
          <datafield tag="245"><subfield code="a">Hidden book</subfield></datafield>
          <datafield tag="942"><subfield code="n">1</subfield></datafield>
        </record>'''
        self.populate(marc_biblios(marc))
        self.assertEqual(local_search('Hidden', 1)['total'], 0)
        with self.assertRaises(KohaError):marc_biblios(b'<record/>')
        with self.assertRaises(KohaError):marc_biblios(b'<!DOCTYPE record><record/>')

    def test_concurrent_import_lease_blocks_duplicate_metadata_scan(self):
        KohaCatalogueState.objects.create(source=source_key(), status='syncing', lease_until=timezone.now() + timedelta(minutes=1))
        client = FakeCatalogue()
        with self.assertRaises(KohaError):sync_catalogue(client=client)
        self.assertEqual(client.calls, [])

    def test_different_koha_source_cannot_read_other_catalogues_or_details(self):
        self.populate()
        with patch.dict(os.environ, {'KOHA_BASE_URL': 'http://different-koha.example.test'}):
            self.assertEqual(self.client.get('/api/discovery/books/1/').status_code, 404)
            self.assertEqual(self.client.get('/api/discovery/search/?q=python').status_code, 503)

    def test_deleted_and_suppressed_detail_is_404(self):
        self.populate()
        self.assertEqual(self.client.get('/api/discovery/books/3/').status_code, 404)
        self.assertEqual(self.client.get('/api/discovery/books/9000/').status_code, 404)

    @patch('apps.discovery.koha_availability.KohaCatalogueClient')
    def test_item_checks_use_only_item_api_and_shared_durable_cache(self, factory):
        self.populate()
        client = factory.return_value
        client.get.return_value = [{'item_id': 1, '_status': ['available'], 'holding_library': {'name': 'Central Library'},
                                    'callnumber': '005.13', 'external_id': 'A1', 'checkout': None}]
        first = self.client.get('/api/discovery/books/1/availability/').json()
        second = self.client.get('/api/discovery/books/1/availability/').json()
        self.assertEqual(first['source'], 'koha')
        self.assertEqual(first['available_copies'], 1)
        self.assertTrue(second['cached'])
        self.assertEqual(client.get.call_count, 1)
        self.assertEqual(client.get.call_args.args[0], 'biblios/1/items')
        self.assertIsNotNone(KohaBook.objects.get(biblio_id=1).availability)

    @patch('apps.discovery.koha_availability.KohaCatalogueClient')
    def test_copy_cache_expires_and_outage_returns_marked_last_observation(self, factory):
        self.populate()
        factory.return_value.get.return_value = [{'_status': ['available']}]
        first = book_availability(1)
        KohaBook.objects.filter(biblio_id=1).update(availability_expires_at=timezone.now() - timedelta(seconds=1))
        factory.return_value.get.side_effect = KohaError('Offline')
        result = book_availability(1)
        self.assertTrue(result['stale'])
        self.assertEqual(result['checked_at'], first['checked_at'])
        self.assertEqual(factory.return_value.get.call_count, 2)

    @patch('apps.discovery.koha_availability.KohaCatalogueClient')
    def test_item_outage_without_cache_is_unknown_not_unavailable(self, factory):
        self.populate()
        factory.return_value.get.side_effect = KohaError('Offline')
        result = book_availability(1)
        self.assertEqual(result['status'], 'unknown')
        self.assertIsNone(result['checked_at'])

    @patch('apps.discovery.koha_availability.KohaCatalogueClient')
    def test_paginated_copies_are_aggregated_without_borrower_information(self, factory):
        self.populate()
        factory.return_value.get.side_effect = [
            [{'_status': ['checked_out'], 'checkout': {'due_date': '2026-12-01', 'patron_id': 42}} for _ in range(100)],
            [{'_status': ['available']}],
        ]
        result = book_availability(1)
        self.assertEqual(result['total_copies'], 101)
        self.assertEqual(result['available_copies'], 1)
        self.assertFalse(result['truncated'])
        self.assertNotIn('patron_id', json.dumps(result))


@override_settings(DISCOVERY_PROVIDER='koha', DISCOVERY_REDIS_URL='')
@patch.dict(os.environ, ENV)
class KohaAvailabilityConcurrencyTests(TransactionTestCase):
    def test_concurrent_copy_reads_contact_koha_only_once(self):
        sync_catalogue(client=FakeCatalogue())
        def read(_):
            close_old_connections()
            try:return book_availability(1)
            finally:close_old_connections()
        def items(*args, **kwargs):
            time.sleep(0.15)
            return [{'_status': ['available']}]
        with patch('apps.discovery.koha_availability.KohaCatalogueClient') as factory:
            factory.return_value.get.side_effect = items
            with ThreadPoolExecutor(max_workers=5) as pool:
                list(pool.map(read, range(5)))
            self.assertEqual(factory.return_value.get.call_count, 1)
