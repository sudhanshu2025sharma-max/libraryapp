from unittest.mock import patch
import os

from django.test import TestCase, override_settings
from django.core.cache import cache
from apps.library_api.koha import get_libraries
from apps.library_api.models import NewArrival
from apps.library_api.models import Ebook, EbookSubject
from apps.library_api.management.commands.import_ebooks import clean_isbn


class KohaProxyTests(TestCase):
    @patch('apps.library_api.views.configured', return_value=False)
    def test_koha_requires_server_url(self, _configured):
        response = self.client.get('/api/koha/libraries/')
        self.assertEqual(response.status_code, 503)

    @patch.dict(os.environ, {'KOHA_BASE_URL': 'https://koha.example.test', 'koha_client_id': 'demo-id', 'koha_client_secret': 'demo-secret'})
    @patch('apps.library_api.koha.requests.get')
    @patch('apps.library_api.koha.requests.post')
    def test_koha_credentials_stay_on_backend(self, post, get):
        post.return_value.json.return_value = {'access_token': 'server-only-token', 'expires_in': 3600}
        post.return_value.headers = {'content-type': 'application/json'}
        get.return_value.json.return_value = [{'library_id': 'MAIN', 'name': 'Main Library'}]
        self.assertEqual(get_libraries()[0]['name'], 'Main Library')
        self.assertEqual(post.call_args.kwargs['auth'], ('demo-id', 'demo-secret'))
        self.assertEqual(get.call_args.kwargs['headers']['Authorization'], 'Bearer server-only-token')


@override_settings(WEBSITE_MEDIA_BASE_URL='http://library.iitd.ac.in/media/')
class NewArrivalApiTests(TestCase):
    def setUp(self):
        cache.clear()
        NewArrival.objects.create(id=1, title='A New Book', author='Asha', category='Science',
                                  cover_image='new-arrivals/2026/05/181639.jpg', is_active=True)
        NewArrival.objects.create(id=2, title='Hidden Book', is_active=False)

    def test_list_search_and_cover_url(self):
        response = self.client.get('/api/new-arrivals/?q=Asha')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['total'], 1)
        self.assertEqual(response.json()['results'][0]['cover_url'],
                         'http://library.iitd.ac.in/media/new-arrivals/2026/05/181639.jpg')
        self.assertEqual(self.client.get('/api/new-arrivals/?q=missing').json()['total'], 0)

    def test_detail_and_inactive_record(self):
        self.assertEqual(self.client.get('/api/new-arrivals/1/').json()['title'], 'A New Book')
        self.assertEqual(self.client.get('/api/new-arrivals/2/').status_code, 404)

    @patch('apps.library_api.new_arrivals.requests.get')
    def test_cover_is_proxied_and_cached(self, get):
        image = b'\xff\xd8small-jpeg\xff\xd9'
        get.return_value.__enter__.return_value.iter_content.return_value = [image]
        get.return_value.__enter__.return_value.headers = {'content-type': 'image/jpeg'}
        get.return_value.__enter__.return_value.url = 'https://library.iitd.ac.in/media/new-arrivals/2026/05/181639.jpg'
        first = self.client.get('/api/new-arrivals/1/cover/')
        second = self.client.get('/api/new-arrivals/1/cover/')
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.content, image)
        self.assertEqual(second.content, image)
        self.assertEqual(get.call_count, 1)
        self.assertEqual(self.client.get('/api/new-arrivals/2/cover/').status_code, 404)

    def tearDown(self):
        cache.clear()


class EbookApiTests(TestCase):
    def setUp(self):
        cache.clear()
        Ebook.objects.create(id=10, title='Algorithms and Data', sort_title='algorithms and data', first_letter='A',
                             author='Ada Reader', publisher='Science Press', subject='Computer Science',
                             isbn='978-0-262-04630-5', isbn_normalized='9780262046305',
                             url='https://example.test/book/10', is_active=True)
        Ebook.objects.create(id=11, title='Architecture and Place', sort_title='architecture and place', first_letter='A',
                             author='Beth Writer', publisher='Design House', subject='Architecture',
                             url='https://example.test/book/11', is_active=True)
        Ebook.objects.create(id=12, title='Hidden Algorithms', sort_title='hidden algorithms', first_letter='H',
                             subject='Computer Science', url='https://example.test/book/12', is_active=False)
        EbookSubject.objects.create(name='Computer Science', book_count=1)

    def tearDown(self):
        cache.clear()

    def test_normalized_isbn(self):
        self.assertEqual(clean_isbn('978-0-262-04630-5'), '9780262046305')

    def test_bounded_az_cursor_and_search(self):
        first = self.client.get('/api/ebooks/?mode=az&letter=A&limit=1').json()
        self.assertEqual(first['results'][0]['id'], 10)
        self.assertTrue(first['has_more'])
        second = self.client.get('/api/ebooks/', {'mode': 'az', 'letter': 'A', 'limit': 1,
                                                   'cursor': first['next_cursor']}).json()
        self.assertEqual(second['results'][0]['id'], 11)
        self.assertFalse(second['has_more'])
        self.assertEqual(self.client.get('/api/ebooks/?mode=keyword&q=algorithms').json()['results'][0]['id'], 10)
        self.assertEqual(self.client.get('/api/ebooks/?mode=subject&q=computer%20science').json()['results'][0]['id'], 10)
        self.assertEqual(self.client.get('/api/ebooks/?mode=keyword&q=978-0-262-04630-5').json()['results'][0]['id'], 10)

    def test_overview_detail_and_inactive(self):
        self.assertEqual(self.client.get('/api/ebooks/overview/').json()['total'], 2)
        self.assertEqual(self.client.get('/api/ebooks/10/').json()['url'], 'https://example.test/book/10')
        self.assertEqual(self.client.get('/api/ebooks/12/').status_code, 404)

    @patch('apps.library_api.ebooks.requests.get')
    def test_cover_cached_by_isbn(self, get):
        image = b'\xff\xd8cover\xff\xd9'
        remote = get.return_value.__enter__.return_value
        remote.status_code = 200
        remote.url = 'https://covers.openlibrary.org/b/isbn/9780262046305-M.jpg'
        remote.headers = {'content-type': 'image/jpeg'}
        remote.iter_content.return_value = [image]
        first = self.client.get('/api/ebooks/10/cover/')
        second = self.client.get('/api/ebooks/10/cover/')
        self.assertEqual(first.content, image)
        self.assertEqual(second.content, image)
        self.assertEqual(get.call_count, 1)
