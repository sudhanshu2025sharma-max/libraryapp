import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from unittest.mock import patch, Mock

import requests
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import connection, close_old_connections
from django.test import TestCase, TransactionTestCase, SimpleTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient, APIRequestFactory, force_authenticate

from .limiting import RATE_MESSAGE, client_ip, guest_wait, ip_key
from .models import GuestWindow, SearchCache
from .normalization import normalize_response, safe_url
from .providers import (ProviderConfigurationError, ProviderQueryError,
                        ProviderUnavailable, fetch_results, signed_headers)
from .service import search_key
from .views import search_view

# Reduced public field shape from the cookie-free IITD response inspected on
# 2026-11-23; synthetic IDs/links keep transient resolver data out of fixtures.
BROWSER_RESPONSE = {
    'record_count': 21, 'page_count': 3, 'query': {'page_number': 1, 'page_size': 10},
    'documents': [{
        'id': 'catalog-1', 'full_title': 'Think <mark>Python</mark>',
        'authors': [{'fullname': 'Downey, Allen B'}], 'publication_years': ['2026'],
        'publisher': 'Shroff Publishers and Distributors', 'content_type': 'Book',
        'isbns': ['9789368081043'], 'snippet': '<p>Programming &amp; algorithms</p>',
        'has_fulltext': False, 'in_holdings': True, 'library_notes': [],
        'link': 'https://libcat.iitd.ac.in/cgi-bin/koha/opac-detail.pl?biblionumber=1',
    }],
}


@override_settings(DISCOVERY_PROVIDER='summon_browser', SUMMON_BROWSER_ENABLED=True,
                   DISCOVERY_REDIS_URL='', DISCOVERY_TRUSTED_PROXIES=[])
class DiscoveryAPITests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.provider = patch('apps.discovery.service.fetch_results')
        self.fetch = self.provider.start()
        self.addCleanup(self.provider.stop)
        self.fetch.return_value = normalize_response(BROWSER_RESPONSE, 'python', 1, 10, 'summon_browser')

    def get(self, query='python', page=1, **extra):
        return self.client.get('/api/discovery/search/', {'q': query, 'page': page}, **extra)

    def expire(self):
        now = timezone.now()
        SearchCache.objects.update(cached_at=now - timedelta(hours=7), expires_at=now - timedelta(hours=1))

    def test_guest_success_and_exact_freshness_interval(self):
        response = self.get()
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual(result['results'][0]['title'], 'Think Python')
        self.assertFalse(result['meta']['cached'])
        self.assertFalse(result['meta']['stale'])
        row = SearchCache.objects.get()
        self.assertEqual((row.expires_at - row.cached_at).total_seconds(), 21600)
        self.assertEqual(self.fetch.call_count, 1)

    def test_guest_limit_shared_ip_exact_message_and_no_upstream_after_limit(self):
        for _ in range(30):
            # Separate client instances model different guest sessions.
            response = APIClient().get('/api/discovery/search/', {'q': 'python'})
            self.assertEqual(response.status_code, 200)
        response = self.get(HTTP_X_FORWARDED_FOR='203.0.113.99')
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.json()['detail'], RATE_MESSAGE)
        self.assertGreater(int(response['Retry-After']), 0)
        self.assertEqual(self.fetch.call_count, 1)

    def test_authenticated_user_exempt_and_authenticated_search_success(self):
        user = get_user_model().objects.create_user(username='discovery-reader')
        self.client.force_authenticate(user=user)
        for _ in range(35):
            self.assertEqual(self.get().status_code, 200)
        self.assertEqual(GuestWindow.objects.count(), 0)

    def test_real_institutional_session_authentication(self):
        from apps.accounts.models import Identity, DeviceSession
        from apps.accounts.services import digest
        user = get_user_model().objects.create_user(username='institution-reader')
        identity = Identity.objects.create(user=user, subject='discovery-subject', entry_number='discovery-entry')
        DeviceSession.objects.create(identity=identity, digest=digest('discovery-test-token'),
                                     expires_at=timezone.now() + timedelta(hours=1))
        self.client.credentials(HTTP_AUTHORIZATION='Token discovery-test-token')
        self.assertEqual(self.get().status_code, 200)
        self.assertFalse(GuestWindow.objects.exists())

    def test_rolling_window_boundary(self):
        now = timezone.now()
        with patch('apps.discovery.limiting.timezone.now', return_value=now):
            for _ in range(30):
                self.assertEqual(self.get().status_code, 200)
        with patch('apps.discovery.limiting.timezone.now', return_value=now + timedelta(seconds=59.9)):
            self.assertEqual(self.get().status_code, 429)
        with patch('apps.discovery.limiting.timezone.now', return_value=now + timedelta(seconds=60)):
            self.assertEqual(self.get().status_code, 200)

    def test_normalized_query_reuses_cache(self):
        self.get('  python   programming ')
        response = self.get('python programming')
        self.assertTrue(response.json()['meta']['cached'])
        self.assertEqual(self.fetch.call_count, 1)

    def test_valid_cache_reused_during_outage_without_provider_call(self):
        self.get()
        self.fetch.side_effect = ProviderUnavailable()
        result = self.get().json()
        self.assertTrue(result['meta']['cached'])
        self.assertFalse(result['meta']['stale'])
        self.assertEqual(self.fetch.call_count, 1)

    def test_expired_cache_refreshes_after_six_hours(self):
        self.get()
        self.expire()
        response = self.get()
        self.assertFalse(response.json()['meta']['cached'])
        self.assertFalse(response.json()['meta']['stale'])
        self.assertEqual(self.fetch.call_count, 2)

    def test_outage_serves_expired_snapshot_as_stale(self):
        self.get()
        self.expire()
        self.fetch.side_effect = ProviderUnavailable()
        result = self.get().json()
        self.assertTrue(result['meta']['stale'])
        self.assertTrue(result['meta']['cached'])
        self.assertEqual(result['results'][0]['title'], 'Think Python')

    def test_no_stale_snapshot_older_than_retention(self):
        self.get()
        SearchCache.objects.update(cached_at=timezone.now() - timedelta(days=31), expires_at=timezone.now() - timedelta(days=30))
        self.fetch.side_effect = ProviderUnavailable()
        self.assertEqual(self.get().status_code, 503)

    def test_outage_without_cache_is_not_zero_results(self):
        self.fetch.side_effect = ProviderUnavailable()
        response = self.get()
        self.assertEqual(response.status_code, 503)
        self.assertNotIn('results', response.json())

    def test_provider_query_error_does_not_fall_back(self):
        self.get()
        self.expire()
        self.fetch.side_effect = ProviderQueryError('Please simplify your search and try again.')
        self.assertEqual(self.get().status_code, 400)

    def test_provider_auth_failure_is_not_hidden_by_stale_data(self):
        self.get()
        self.expire()
        self.fetch.side_effect = ProviderConfigurationError()
        self.assertEqual(self.get().status_code, 503)

    def test_zero_results_is_a_success_and_is_cached(self):
        raw = {'record_count': 0, 'page_count': 0, 'documents': []}
        self.fetch.return_value = normalize_response(raw, 'nothing', 1, 10, 'summon_browser')
        response = self.get('nothing')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['results'], [])
        self.assertTrue(self.get('nothing').json()['meta']['cached'])

    def test_pages_have_separate_cache_entries(self):
        self.get()
        self.get(page=2)
        self.assertEqual(self.fetch.call_count, 2)
        self.assertEqual(SearchCache.objects.count(), 2)
        self.assertTrue(self.get(page=2).json()['meta']['cached'])

    def test_invalid_input_never_reaches_provider(self):
        for params in ({}, {'q': 'x'}, {'q': 'x' * 201}, {'q': 'python', 'page': '-1'},
                       {'q': 'python', 'page': '10001'}, {'q': 'python', 'page': '1.2'},
                       {'q': 'python', 'sort': 'date'}, {'q': 'py\x00thon'}):
            self.assertEqual(self.client.get('/api/discovery/search/', params).status_code, 400)
        self.assertEqual(self.client.get('/api/discovery/search/?q=python&q=other').status_code, 400)
        self.fetch.assert_not_called()

    @override_settings(DISCOVERY_TRUSTED_PROXIES=['10.0.0.0/8'])
    def test_proxy_chain_trust_is_bounded(self):
        factory = APIRequestFactory()
        request = factory.get('/', REMOTE_ADDR='10.1.1.1', HTTP_X_FORWARDED_FOR='198.51.100.4, 203.0.113.2, 10.2.2.2')
        self.assertEqual(client_ip(request), '203.0.113.2')
        request = factory.get('/', REMOTE_ADDR='203.0.113.9', HTTP_X_FORWARDED_FOR='198.51.100.4')
        self.assertEqual(client_ip(request), '203.0.113.9')
        request = factory.get('/', REMOTE_ADDR='10.1.1.1', HTTP_X_FORWARDED_FOR='malformed, 203.0.113.2')
        self.assertEqual(client_ip(request), '10.1.1.1')

    def test_different_ips_have_independent_limits(self):
        for _ in range(30):
            self.get(REMOTE_ADDR='203.0.113.4')
        self.assertEqual(self.get(REMOTE_ADDR='203.0.113.4').status_code, 429)
        self.assertEqual(self.get(REMOTE_ADDR='203.0.113.5').status_code, 200)

    def test_provider_change_invalidates_cache(self):
        self.get()
        with override_settings(SUMMON_ACCESS_ID='new-tenant'):
            self.get()
        self.assertEqual(self.fetch.call_count, 2)

    def test_inflight_refresh_is_bounded_and_not_duplicated(self):
        SearchCache.objects.create(key=search_key('python', 1, 10), lease_until=timezone.now() + timedelta(seconds=30))
        with patch('apps.discovery.service.time.sleep'):
            self.assertEqual(self.get().status_code, 503)
        self.fetch.assert_not_called()

    @override_settings(DISCOVERY_REDIS_URL='redis://localhost:6379/15')
    @patch('redis.Redis.from_url')
    def test_redis_window_and_fail_closed(self, factory):
        client = factory.return_value
        client.eval.return_value = 8
        response = self.get()
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response['Retry-After'], '8')
        self.assertEqual(client.eval.call_args.args[1], 1)
        self.assertTrue(client.eval.call_args.args[2].startswith('discovery:guest:'))
        import redis
        client.eval.side_effect = redis.ConnectionError('unavailable')
        self.assertEqual(self.get().status_code, 503)
        self.assertFalse(GuestWindow.objects.exists())
        self.fetch.assert_not_called()


@override_settings(DISCOVERY_PROVIDER='summon_browser', SUMMON_BROWSER_ENABLED=True,
                   DISCOVERY_REDIS_URL='', DISCOVERY_TRUSTED_PROXIES=[])
class ConcurrencyTests(TransactionTestCase):
    def test_atomic_guest_window_across_workers(self):
        if connection.vendor != 'postgresql':
            self.skipTest('Row-lock concurrency must be verified against PostgreSQL.')
        def hit(_):
            close_old_connections()
            try:
                req = APIRequestFactory().get('/api/discovery/search/', {'q': 'python'})
                return search_view(req).status_code
            finally:
                close_old_connections()
        with patch('apps.discovery.service.fetch_results', return_value=normalize_response(BROWSER_RESPONSE, 'python', 1, 10, 'summon_browser')):
            with ThreadPoolExecutor(max_workers=8) as pool:
                results = list(pool.map(hit, range(40)))
        self.assertEqual(results.count(200), 30)
        self.assertEqual(results.count(429), 10)
        self.assertEqual(len(GuestWindow.objects.get().timestamps), 30)

    def test_concurrent_cache_miss_contacts_provider_once(self):
        if connection.vendor != 'postgresql':
            self.skipTest('Concurrency requires PostgreSQL row locks.')
        from .service import search
        def hit(_):
            close_old_connections()
            try:
                return search('python', 1, 10)
            finally:
                close_old_connections()
        def fetch(*args):
            time.sleep(0.2)
            return normalize_response(BROWSER_RESPONSE, 'python', 1, 10, 'summon_browser')
        with patch('apps.discovery.service.fetch_results', side_effect=fetch) as provider:
            with ThreadPoolExecutor(max_workers=5) as pool:
                results = list(pool.map(hit, range(5)))
        self.assertEqual(provider.call_count, 1)
        self.assertEqual(len(results), 5)


class NormalizationTests(SimpleTestCase):
    def test_browser_mapping_strips_html_and_preserves_unknown_availability(self):
        result = normalize_response(BROWSER_RESPONSE, 'python', 1, 10, 'summon_browser')
        item = result['results'][0]
        self.assertEqual(item['authors'], ['Downey, Allen B'])
        self.assertEqual(item['year'], '2026')
        self.assertEqual(item['description'], 'Programming & algorithms')
        self.assertTrue(item['in_holdings'])
        self.assertNotIn('available', item)
        self.assertEqual(result['pagination']['total_pages'], 3)
        self.assertTrue(result['pagination']['has_next'])

    def test_official_document_arrays(self):
        raw = {'recordCount': 1, 'pageCount': 1, 'documents': [{
            'ID': ['official-1'], 'Title': ['A <em>journal</em> article'], 'Author': ['Ada'],
            'PublicationDate': ['20230101'], 'ContentType': ['Journal Article'],
            'PublicationTitle': ['Research Journal'], 'DOI': ['10.1234/example'],
            'ISSN': ['1234-5678'], 'hasFullText': True,
        }]}
        item = normalize_response(raw, 'journal', 1, 10, 'summon_api')['results'][0]
        self.assertEqual(item['category'], 'article')
        self.assertEqual(item['year'], '2023')
        self.assertTrue(item['full_text'])
        self.assertIsNone(item['in_holdings'])
        self.assertEqual(item['source_title'], 'Research Journal')

    def test_reject_malformed_or_error_payload_instead_of_caching_empty_success(self):
        for raw in ({}, {'documents': [], 'record_count': 'wrong', 'page_count': 1},
                    {'errors': [{'code': '500'}]}, {'documents': [None], 'record_count': 1, 'page_count': 1}):
            with self.assertRaises(ProviderUnavailable):
                normalize_response(raw, 'python', 1, 10, 'summon_browser')

    def test_query_errors_and_page_clamping_are_not_outages(self):
        with self.assertRaises(ProviderQueryError):
            normalize_response({'errors': [{'code': '400'}]}, 'test', 1, 10, 'summon_api')
        with self.assertRaises(ProviderQueryError):
            normalize_response(BROWSER_RESPONSE, 'test', 2, 10, 'summon_browser')

    def test_resource_links_cannot_open_search_or_executable_schemes(self):
        for url in ('javascript:alert(1)', 'file:///etc/passwd', 'https://iitd.summon.serialssolutions.com/#!/search?q=x', 'https://user:pass@example.test/'):
            self.assertIsNone(safe_url(url))
        self.assertIsNotNone(safe_url('https://iitd.summon.serialssolutions.com/2.0.0/link/0/example'))


@override_settings(DISCOVERY_PROVIDER='summon_browser', SUMMON_BROWSER_ENABLED=True)
class ProviderTests(SimpleTestCase):
    def response(self, status=200, payload=None, content_type='application/json'):
        import json
        response = Mock(status_code=status, headers={'Content-Type': content_type})
        response.__enter__ = Mock(return_value=response)
        response.__exit__ = Mock(return_value=False)
        response.iter_content.return_value = [json.dumps(payload if payload is not None else BROWSER_RESPONSE).encode()]
        return response

    @patch('apps.discovery.providers.requests.get')
    def test_browser_transport_no_cookies_or_session_replay(self, get):
        get.return_value = self.response()
        self.assertEqual(fetch_results('python', 1, 10)['total'], 21)
        kwargs = get.call_args.kwargs
        self.assertNotIn('cookies', kwargs)
        self.assertNotIn('Authorization', kwargs['headers'])
        self.assertFalse(kwargs['allow_redirects'])
        self.assertEqual(kwargs['params']['pn'], '1')

    @override_settings(SUMMON_BROWSER_ENABLED=False)
    @patch('apps.discovery.providers.requests.get')
    def test_browser_requires_operator_approval(self, get):
        with self.assertRaises(ProviderConfigurationError):fetch_results('python', 1, 10)
        get.assert_not_called()

    @patch('apps.discovery.providers.requests.get')
    def test_upstream_status_classification(self, get):
        for status in (401, 403, 302):
            get.return_value = self.response(status)
            with self.assertRaises(ProviderConfigurationError):fetch_results('python', 1, 10)
        get.return_value = self.response(400)
        with self.assertRaises(ProviderQueryError):fetch_results('python', 1, 10)
        for status in (429, 500, 503):
            get.return_value = self.response(status)
            with self.assertRaises(ProviderUnavailable):fetch_results('python', 1, 10)

    @patch('apps.discovery.providers.requests.get', side_effect=requests.Timeout())
    def test_timeout_is_an_outage(self, get):
        with self.assertRaises(ProviderUnavailable):fetch_results('python', 1, 10)

    @override_settings(DISCOVERY_PROVIDER='summon_api', SUMMON_ACCESS_ID='', SUMMON_SECRET_KEY='')
    @patch('apps.discovery.providers.requests.get')
    def test_official_api_fails_cleanly_without_credentials(self, get):
        with self.assertRaises(ProviderConfigurationError):fetch_results('python', 1, 10)
        get.assert_not_called()

    @override_settings(SUMMON_SECRET_KEY='ed2ee2e0-65c1-11de-8a39-0800200c9a66', SUMMON_ACCESS_ID='test', SUMMON_CLIENT_KEY='')
    def test_official_hmac_canonical_request(self):
        # Canonical input from Ex Libris, JSON digest independently checked with
        # OpenSSL. The published XML example's digest disagrees with its inputs.
        headers = signed_headers('https://api.summon.serialssolutions.com/2.0.0/search',
                                 {'q': 'forest', 'ff': 'ContentType,or,1,15'},
                                 'Tue, 30 Jun 2009 12:10:24 GMT')
        self.assertEqual(headers['Authorization'], 'Summon test;FUIKCfzd97puCb8LOR9LsU2sDLg=')
