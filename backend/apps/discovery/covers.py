"""ISBN covers using the same Amazon endpoint as Koha's OPAC.

Only trusted catalogue ISBNs enter fixed provider URLs. Cache images across workers
and restarts; reject tiny provider placeholders instead of showing blank covers.
"""
import io
import re
import time
from urllib.parse import urlsplit

import requests
from PIL import Image, UnidentifiedImageError
from django.conf import settings
from django.core.cache.backends.filebased import FileBasedCache
from django.http import HttpResponse
from rest_framework.response import Response

AMAZON = 'https://images-na.ssl-images-amazon.com'
OPEN_LIBRARY = 'https://covers.openlibrary.org'
cover_cache = FileBasedCache(str(settings.BASE_DIR / '.catalogue_cover_cache'),
                            {'OPTIONS': {'MAX_ENTRIES': 30000}})


def isbn_candidates(values):
    result = []
    for value in values[:3]:
        isbn = re.sub(r'[^0-9Xx]', '', value).upper()
        if not re.fullmatch(r'(?:[0-9]{13}|[0-9]{9}[0-9X])', isbn):
            continue
        # Amazon's book ASIN is generally ISBN-10. 979 has no ISBN-10 equivalent.
        if isbn.startswith('978') and len(isbn) == 13:
            stem = isbn[3:12]
            check = (-sum((10 - i) * int(digit) for i, digit in enumerate(stem))) % 11
            result.append(stem + ('X' if check == 10 else str(check)))
        result.append(isbn)
    return list(dict.fromkeys(result))


def catalogue_cover(values):
    identifiers = isbn_candidates(values)
    if not identifiers:
        return Response({'detail': 'Cover not found.'}, status=404)
    key = 'isbn-v1:' + ':'.join(identifiers)
    cached = cover_cache.get(key)
    if cached is None:
        deadline = time.monotonic() + 12
        failed = False
        cached = (b'', '')
        urls = [f'{AMAZON}/images/P/{isbn}.01.MZZZZZZZ.jpg' for isbn in identifiers]
        urls += [f'{OPEN_LIBRARY}/b/isbn/{isbn}-M.jpg?default=false' for isbn in identifiers]
        for url in urls:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                failed = True
                break
            try:
                with requests.get(url, timeout=min(3, remaining), stream=True,
                                  allow_redirects=False) as remote:
                    if remote.status_code == 404:
                        continue
                    if remote.status_code != 200:
                        failed = True
                        continue
                    if urlsplit(remote.url).hostname not in ('images-na.ssl-images-amazon.com', 'covers.openlibrary.org'):
                        failed = True
                        continue
                    if not remote.headers.get('content-type', '').lower().startswith('image/'):
                        failed = True
                        continue
                    parts, size = [], 0
                    for part in remote.iter_content(65536):
                        size += len(part)
                        if size > 1_000_000 or time.monotonic() > deadline:
                            raise ValueError('Image too large or slow')
                        parts.append(part)
                    data = b''.join(parts)
                    with Image.open(io.BytesIO(data)) as image:
                        if image.width < 40 or image.height < 40:
                            continue
                        content_type = Image.MIME.get(image.format)
                        image.verify()
                    if content_type not in ('image/jpeg', 'image/png', 'image/webp', 'image/gif'):
                        continue
                    cached = (data, content_type)
                    break
            except (requests.RequestException, ValueError, OSError, UnidentifiedImageError):
                failed = True
        # Short backoff for temporary failures, longer for genuine missing covers.
        cover_cache.set(key, cached, 604800 if cached[0] else (30 if failed else 3600))
    if not cached[0]:
        return Response({'detail': 'Cover unavailable.'}, status=404,
                        headers={'Cache-Control': 'no-store'})
    response = HttpResponse(cached[0], content_type=cached[1])
    response['Cache-Control'] = 'public, max-age=604800'
    return response
