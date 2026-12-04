import io
from unittest.mock import patch, MagicMock
from PIL import Image
from django.test import SimpleTestCase
from .covers import catalogue_cover, isbn_candidates


class CoverTests(SimpleTestCase):
    def image(self, size=(80, 120)):
        stream = io.BytesIO()
        Image.new('RGB', size, 'blue').save(stream, 'JPEG')
        return stream.getvalue()

    def remote(self, data):
        response = MagicMock()
        response.__enter__.return_value = response
        response.status_code = 200
        response.url = 'https://images-na.ssl-images-amazon.com/images/P/1492051365.01.MZZZZZZZ.jpg'
        response.headers = {'content-type': 'image/jpeg'}
        response.iter_content.return_value = [data]
        return response

    def test_isbn_conversion_and_invalid_identifiers(self):
        self.assertEqual(isbn_candidates(['978-1-4920-5136-7']), ['1492051365', '9781492051367'])
        self.assertEqual(isbn_candidates(['not an ISBN']), [])
        self.assertEqual(isbn_candidates(['9791234567896']), ['9791234567896'])

    @patch('apps.discovery.covers.cover_cache')
    @patch('apps.discovery.covers.requests.get')
    def test_amazon_cover_is_cached_and_reused(self, get, cache):
        data = self.image()
        cache.get.return_value = None
        get.return_value = self.remote(data)
        result = catalogue_cover(['9781492051367'])
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.content, data)
        self.assertIn('/1492051365.01.MZZZZZZZ.jpg', get.call_args.args[0])
        cache.set.assert_called_once()
        cache.get.return_value = (data, 'image/jpeg')
        self.assertEqual(catalogue_cover(['9781492051367']).content, data)
        self.assertEqual(get.call_count, 1)

    @patch('apps.discovery.covers.cover_cache')
    @patch('apps.discovery.covers.requests.get')
    def test_tiny_placeholder_rejected_and_next_cover_tried(self, get, cache):
        cache.get.return_value = None
        data = self.image()
        get.side_effect = [self.remote(self.image((1, 1))), self.remote(data)]
        self.assertEqual(catalogue_cover(['9781492051367']).content, data)
        self.assertEqual(get.call_count, 2)

    @patch('apps.discovery.covers.cover_cache')
    @patch('apps.discovery.covers.requests.get')
    def test_openlibrary_fallback_after_amazon_missing(self, get, cache):
        cache.get.return_value = None
        missing = self.remote(b'')
        missing.status_code = 404
        data = self.image()
        fallback = self.remote(data)
        fallback.url = 'https://covers.openlibrary.org/b/isbn/1492051365-M.jpg'
        get.side_effect = [missing, missing, fallback]
        self.assertEqual(catalogue_cover(['9781492051367']).content, data)
        self.assertIn('covers.openlibrary.org', get.call_args.args[0])

    @patch('apps.discovery.covers.requests.get')
    def test_invalid_input_never_becomes_a_remote_url(self, get):
        self.assertEqual(catalogue_cover(['https://example.test']).status_code, 404)
        get.assert_not_called()
