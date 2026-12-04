import json
import os
from datetime import timedelta
from unittest.mock import patch, MagicMock

from django.core.cache import cache
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone

from .availability import (attach_page_availability, availability_for_results,
                           normalize_koha_item, lookup_koha, same_record, summary, unknown)
from .models import SearchCache
from .normalization import normalize_response
from .page_provider import fetch_page_results, search_response_matches
from .providers import fetch_results, ProviderUnavailable
from .service import search_key
from .tests import BROWSER_RESPONSE


class CopyStatusTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def test_only_explicit_available_status_is_available(self):
        self.assertEqual(normalize_koha_item({'_status': ['available']})['status'], 'available')
        self.assertEqual(normalize_koha_item({'_status': ['available', 'restricted']})['status'], 'unavailable')
        self.assertEqual(normalize_koha_item({'_status': ['checked_out']})['label'], 'On loan')
        self.assertEqual(normalize_koha_item({'_status': ['on_hold']})['label'], 'On hold')
        self.assertEqual(normalize_koha_item({'_status': 'available'})['status'], 'available')
        self.assertEqual(normalize_koha_item({'checked_out_date': None, 'not_for_loan_status': 0})['status'], 'unknown')
        self.assertEqual(normalize_koha_item({})['status'], 'unknown')

    def test_checkout_and_restrictions_override_available_flag(self):
        for fields in ({'checked_out_date': '2026-11-01'}, {'lost_status': 1},
                       {'damaged_status': 1}, {'withdrawn': 1}, {'not_for_loan_status': -1},
                       {'restricted_status': 1}, {'transfer': {'to_library_id': 'IITD'}}):
            self.assertEqual(normalize_koha_item({'_status': 'available', **fields})['status'], 'unavailable')

    def test_copy_projection_never_exposes_patron_or_checkout_object(self):
        item = normalize_koha_item({'_status': 'checked_out', 'holding_library': {'name': 'Central Library'},
                                    'callnumber': '005.13 PYT', 'checkout': {
                                        'due_date': '2026-12-01', 'patron_id': 123, 'private_field': 'not-public'}})
        self.assertEqual(item['label'], 'On loan')
        self.assertEqual(item['location'], 'Central Library')
        self.assertEqual(item['due_date'], '2026-12-01')
        self.assertNotIn('patron', json.dumps(item))
        self.assertNotIn('not-public', json.dumps(item))

    def test_same_numeric_identifier_is_not_enough_for_koha_match(self):
        resource = {'title': 'Think Python', 'isbns': ['9789368081043']}
        self.assertFalse(same_record(resource, {'title': 'Unrelated', 'isbn': '9780000000001'}))
        self.assertTrue(same_record(resource, {'title': 'Think Python: a guide', 'isbn': ''}))
        self.assertTrue(same_record(resource, {'title': 'Other edition title', 'isbn': '978-9368081043'}))

    @override_settings(DISCOVERY_KOHA_SOURCE='QD-')
    @patch.dict(os.environ, {'KOHA_BASE_URL': 'http://koha.example.test'})
    @patch('apps.discovery.availability.configured', return_value=True)
    @patch('apps.discovery.availability.get_access_token', return_value='test-secret')
    @patch('apps.discovery.availability.requests.get')
    def test_direct_koha_lookup_validates_record_and_caches_public_copy_status(self, get, token, configured):
        biblio = MagicMock(status_code=200)
        biblio.json.return_value = {'title': 'Think Python', 'isbn': '9789368081043'}
        copies = MagicMock(status_code=200)
        copies.json.return_value = [{'_status': 'available', 'callnumber': '005.13', 'holding_library_id': 'IITD'}]
        get.side_effect = [biblio, copies]
        resource = {'id': 'catalog-1', 'availability_id': 'QD- 294867', 'title': 'Think Python', 'isbns': ['9789368081043']}
        value = lookup_koha(resource)
        self.assertEqual(value['status'], 'available')
        self.assertEqual(value['source'], 'koha')
        self.assertNotIn('test-secret', json.dumps(value))
        self.assertTrue(lookup_koha(resource)['cached'])
        self.assertEqual(get.call_count, 2)

    @override_settings(DISCOVERY_KOHA_SOURCE='QD-')
    @patch.dict(os.environ, {'KOHA_BASE_URL': 'http://koha.example.test'})
    @patch('apps.discovery.availability.configured', return_value=True)
    @patch('apps.discovery.availability.get_access_token', return_value='test-secret')
    @patch('apps.discovery.availability.requests.get')
    def test_missing_koha_record_is_unknown_not_zero_copies_or_available(self, get, token, configured):
        get.return_value.status_code = 404
        value = lookup_koha({'id': 'catalog-1', 'availability_id': 'QD- 294867'})
        self.assertEqual(value['status'], 'unknown')
        self.assertEqual(value['reason'], 'record_not_found')

    @patch('apps.discovery.availability.requests.get')
    def test_unrelated_catalogues_never_use_local_numeric_ids(self, get):
        self.assertEqual(lookup_koha({'availability_id': 'OTHER 12'})['status'], 'unknown')
        get.assert_not_called()

    def test_browser_capture_maps_actual_catalogue_availability_without_using_fulltext(self):
        resources = [{'id': 'catalog-1', 'availability_id': 'QD- 294867', 'full_text': False}]
        attach_page_availability(resources, [{'id': 'QD- 294867', 'availabilities': [{
            'status': 'available', 'statusMessage': 'Available', 'location': 'Central Library',
            'callNumber': '005.13', 'displayString': 'Available at Central Library',
        }]}])
        self.assertEqual(resources[0]['availability']['status'], 'available')
        self.assertEqual(resources[0]['availability']['items'][0]['call_number'], '005.13')
        self.assertEqual(resources[0]['availability']['source'], 'summon_catalogue')

    @patch('apps.discovery.availability.lookup_koha', return_value=unknown())
    def test_old_observation_is_labelled_stale_when_refresh_fails(self, lookup):
        value = summary([{'status': 'available', 'label': 'Available'}], 'summon_catalogue')
        value['checked_at'] = (timezone.now() - timedelta(minutes=2)).isoformat()
        resources = [{'id': 'catalog-1', 'availability_id': 'QD- 294867', 'availability': value}]
        result = availability_for_results(resources)[0]['availability']
        self.assertTrue(result['stale'])
        self.assertTrue(result['label'].startswith('Last reported:'))

    @patch('apps.discovery.availability.lookup_koha')
    def test_recent_page_availability_does_not_duplicate_koha_lookup(self, lookup):
        value = summary([{'status': 'available', 'label': 'Available'}], 'summon_catalogue')
        result = availability_for_results([{'id': 'catalog-1', 'availability': value}])
        self.assertEqual(result[0]['availability']['status'], 'available')
        lookup.assert_not_called()


@override_settings(DISCOVERY_PROVIDER='summon_page', SUMMON_PAGE_URL='https://iitd.summon.serialssolutions.com', SUMMON_PAGE_PROXY='')
class PageCaptureTests(SimpleTestCase):
    def test_capture_requires_matching_origin_query_and_page(self):
        base = 'https://iitd.summon.serialssolutions.com'
        self.assertTrue(search_response_matches(base + '/api/search?q=Python+guide&pn=2', base, 'Python guide', 2))
        for url in (base + '/api/search?q=wrong&pn=2', 'https://evil.test/api/search?q=Python+guide&pn=2',
                    base + '/api/search?q=Python+guide&pn=1', base + '/autocomplete?q=Python+guide&pn=2'):
            self.assertFalse(search_response_matches(url, base, 'Python guide', 2))

    @patch('playwright.sync_api.sync_playwright')
    @patch('apps.discovery.providers.requests.get')
    def test_url_navigation_captures_json_without_direct_api_request_or_stealth(self, get, factory):
        runtime = factory.return_value.__enter__.return_value
        browser = runtime.chromium.launch.return_value
        page = browser.new_context.return_value.new_page.return_value
        page.goto.return_value.status = 200
        response = page.expect_response.return_value.__enter__.return_value.value
        response.status = 200
        response.headers = {'content-type': 'application/json'}
        response.body.return_value = json.dumps(BROWSER_RESPONSE).encode()
        result = fetch_results('python', 1, 10)
        self.assertEqual(result['results'][0]['title'], 'Think Python')
        self.assertEqual(result['meta']['source'], 'summon_page')
        self.assertIn('/#!/search?', page.goto.call_args.args[0])
        self.assertIn('q=python', page.goto.call_args.args[0])
        self.assertNotIn('args', runtime.chromium.launch.call_args.kwargs)
        get.assert_not_called()
        browser.close.assert_called_once()

    @patch('playwright.sync_api.sync_playwright')
    def test_browser_failure_is_a_provider_outage(self, factory):
        from playwright.sync_api import Error
        factory.return_value.__enter__.return_value.chromium.launch.side_effect = Error('Browser missing')
        with self.assertRaises(ProviderUnavailable):
            fetch_page_results('python', 1, 10)

    def test_prototype_author_aliases_are_supported(self):
        raw = {'recordCount': 1, 'items': [{
            'id': 'r1', 'title': ['Python'], 'author_norm_author': [{'name': 'Ada'}],
        }]}
        result = normalize_response(raw, 'python', 1, 10, 'summon_page')
        self.assertEqual(result['results'][0]['authors'], ['Ada'])
        self.assertEqual(result['pagination']['total_pages'], 1)


@override_settings(DISCOVERY_PROVIDER='summon_page', DISCOVERY_REDIS_URL='', DISCOVERY_TRUSTED_PROXIES=[])
class AvailabilityAPITests(TestCase):
    def setUp(self):
        cache.clear()
        self.payload = normalize_response(BROWSER_RESPONSE, 'python', 1, 10, 'summon_page')
        SearchCache.objects.create(key=search_key('python', 1, 10), payload=self.payload,
                                   cached_at=timezone.now(), expires_at=timezone.now() + timedelta(hours=6))

    @patch('apps.discovery.views.availability_for_results', return_value=[{'id': 'catalog-1', 'availability': unknown()}])
    def test_copy_lookup_only_uses_cached_provider_records(self, lookup):
        response = self.client.get('/api/discovery/availability/?q=python&page=1')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['results'][0]['id'], 'catalog-1')
        self.assertEqual(lookup.call_args.args[0], self.payload['results'])
        self.assertEqual(self.client.get('/api/discovery/availability/?q=other').status_code, 404)
        self.assertEqual(self.client.get('/api/discovery/availability/?q=python&url=http://evil.test').status_code, 400)

    @patch('apps.discovery.views.availability_for_results', return_value=[])
    def test_copy_check_has_separate_atomic_guest_budget(self, lookup):
        for _ in range(30):
            self.assertEqual(self.client.get('/api/discovery/availability/?q=python').status_code, 200)
        self.assertEqual(self.client.get('/api/discovery/availability/?q=python').status_code, 429)
        self.assertEqual(self.client.get('/api/discovery/search/?q=python').status_code, 200)
