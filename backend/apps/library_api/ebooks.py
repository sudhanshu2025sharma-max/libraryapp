"""Stable, bounded API for e-resources; currently backed by local e-book data."""

import base64
import fcntl
import hashlib
import json
import re
import time
from threading import BoundedSemaphore
from urllib.parse import urlparse

import requests
from django.conf import settings
from django.core.cache import cache
from django.db import connection
from django.db.models import Q
from django.http import HttpResponse
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import Ebook, EbookSubject

COVER_SLOTS = BoundedSemaphore(1)
COVER_HOST = 'https://covers.openlibrary.org'


def catalog_version():
    marker = settings.BASE_DIR / 'ebook_catalog.version'
    try:
        return str(marker.stat().st_mtime_ns)
    except FileNotFoundError:
        return 'initial'


def reserve_cover_lookup():
    """Keep ISBN lookups at one per second across local worker processes."""
    marker = settings.BASE_DIR / '.ebook_cover_rate'
    with marker.open('a+') as stream:
        fcntl.flock(stream.fileno(), fcntl.LOCK_EX)
        try:
            stream.seek(0)
            try:
                previous = float(stream.read() or '0')
            except ValueError:
                previous = 0
            time.sleep(max(0, previous + 1.0 - time.time()))
            stream.seek(0)
            stream.truncate()
            stream.write(str(time.time()))
            stream.flush()
        finally:
            fcntl.flock(stream.fileno(), fcntl.LOCK_UN)


def serialize(item, detail=False):
    payload = {
        'id': item.id, 'title': item.title, 'author': item.author,
        'publisher': item.publisher, 'subject': item.subject,
        'year': item.year, 'isbn': item.isbn,
        'cover_url': f'/api/ebooks/{item.id}/cover/' if item.isbn_normalized else None,
    }
    if detail:
        payload.update({'volume_edition': item.volume_edition, 'url': item.url})
    return payload


def cursor_encode(item):
    value = json.dumps([item.sort_title, item.id], ensure_ascii=False, separators=(',', ':'))
    return base64.urlsafe_b64encode(value.encode()).decode().rstrip('=')


def cursor_decode(value):
    if not value or len(value) > 2000:
        return None
    try:
        decoded = json.loads(base64.urlsafe_b64decode(value + '=' * (-len(value) % 4)))
        if isinstance(decoded, list) and len(decoded) == 2 and isinstance(decoded[0], str) and isinstance(decoded[1], int):
            return decoded
    except (ValueError, TypeError, UnicodeDecodeError):
        pass
    return None


def fts_expression(value, subject_only=False):
    words = re.findall(r'[^\W_]+', value.casefold(), re.UNICODE)[:6]
    if not words:
        return None
    prefix = 'subject:' if subject_only else ''
    return ' AND '.join(f'{prefix}"{word}"*' for word in words)


def search_items(mode, value, letter, cursor, limit):
    after = cursor_decode(cursor)
    if mode == 'az' or not value:
        queryset = Ebook.objects.filter(is_active=True, first_letter=letter)
        if after:
            queryset = queryset.filter(Q(sort_title__gt=after[0]) | Q(sort_title=after[0], id__gt=after[1]))
        return list(queryset.order_by('sort_title', 'id')[:limit + 1])
    if mode == 'keyword' and re.fullmatch(r'[\dXx-]{10,25}', value):
        isbn = re.sub(r'[^0-9X]', '', value.upper())
        queryset = Ebook.objects.filter(is_active=True, isbn_normalized=isbn)
        if after:
            queryset = queryset.filter(Q(sort_title__gt=after[0]) | Q(sort_title=after[0], id__gt=after[1]))
        return list(queryset.order_by('sort_title', 'id')[:limit + 1])
    if connection.vendor == 'sqlite':
        expression = fts_expression(value, mode == 'subject')
        if expression is None:
            return []
        sql = 'SELECT e.* FROM library_ebook e JOIN ebook_fts ON ebook_fts.rowid=e.id WHERE ebook_fts MATCH %s AND e.is_active=1'
        params = [expression]
        if after:
            sql += ' AND (e.sort_title > %s OR (e.sort_title = %s AND e.id > %s))'
            params.extend([after[0], after[0], after[1]])
        sql += ' ORDER BY e.sort_title, e.id LIMIT %s'
        params.append(limit + 1)
        return list(Ebook.objects.raw(sql, params))
    # Keeps the endpoint usable if the backing catalog is later moved to PostgreSQL.
    lookup = 'subject__icontains' if mode == 'subject' else 'title__icontains'
    queryset = Ebook.objects.filter(is_active=True).filter(**{lookup: value})
    if mode == 'keyword':
        predicate = (
            Q(title__icontains=value) | Q(author__icontains=value) |
            Q(publisher__icontains=value) | Q(subject__icontains=value)
        )
        isbn_query = re.sub(r'[^0-9X]', '', value.upper())
        if isbn_query:
            predicate |= Q(isbn_normalized__icontains=isbn_query)
        queryset = Ebook.objects.filter(is_active=True).filter(predicate)
    if after:
        queryset = queryset.filter(Q(sort_title__gt=after[0]) | Q(sort_title=after[0], id__gt=after[1]))
    return list(queryset.order_by('sort_title', 'id')[:limit + 1])


@api_view(['GET'])
def list_ebooks(request):
    mode = request.query_params.get('mode', 'az')
    if mode not in ('az', 'keyword', 'subject'):
        return Response({'detail': 'Invalid search mode.'}, status=400)
    value = str(request.query_params.get('q', '')).strip()[:100]
    if mode != 'az' and len(value) < 2:
        return Response({'detail': 'Enter at least two characters.'}, status=400)
    letter = str(request.query_params.get('letter', 'A')).upper()[:1]
    if letter not in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ#':
        letter = 'A'
    cursor = str(request.query_params.get('cursor', ''))[:2000]
    try:
        limit = min(24, max(1, int(request.query_params.get('limit', 20))))
    except (TypeError, ValueError):
        limit = 20
    version = catalog_version()
    key = 'ebooks:list:' + hashlib.sha256(json.dumps([version, mode, value, letter, cursor, limit]).encode()).hexdigest()
    payload = cache.get(key)
    if payload is None:
        items = search_items(mode, value, letter, cursor, limit)
        more = len(items) > limit
        visible = items[:limit]
        payload = {
            'results': [serialize(item) for item in visible],
            'next_cursor': cursor_encode(visible[-1]) if more and visible else None,
            'has_more': more,
        }
        cache.set(key, payload, 120)
    return Response(payload)


@api_view(['GET'])
def ebook_overview(request):
    version = catalog_version()
    key = f'ebooks:overview:{version}'
    payload = cache.get(key)
    if payload is None:
        payload = {
            'total': Ebook.objects.filter(is_active=True).count(),
            'subjects': list(EbookSubject.objects.values('name', 'book_count')[:24]),
        }
        cache.set(key, payload, 600)
    return Response(payload)


@api_view(['GET'])
def ebook_detail(request, ebook_id):
    version = catalog_version()
    key = f'ebooks:detail:{version}:{ebook_id}'
    payload = cache.get(key)
    if payload is None:
        item = Ebook.objects.filter(pk=ebook_id, is_active=True).first()
        if item is None:
            return Response({'detail': 'E-book not found.'}, status=404)
        payload = serialize(item, detail=True)
        cache.set(key, payload, 600)
    return Response(payload)


@api_view(['GET'])
def ebook_cover(request, ebook_id):
    item = Ebook.objects.filter(pk=ebook_id, is_active=True).only('isbn_normalized').first()
    if item is None or not item.isbn_normalized:
        return Response({'detail': 'Cover not found.'}, status=404)
    return isbn_cover(item.isbn_normalized)


def isbn_cover(isbn):
    """Shared ISBN-only cover proxy; callers resolve trusted catalogue records."""
    if not re.fullmatch(r'(?:[0-9]{13}|[0-9]{9}[0-9Xx])', isbn):
        return Response({'detail': 'Cover not found.'}, status=404)
    key = f'ebooks:cover:{isbn}'
    cached = cache.get(key)
    if cached is None:
        if not COVER_SLOTS.acquire(timeout=30):
            return Response({'detail': 'Cover service is busy.'}, status=503)
        try:
            cached = cache.get(key)
            if cached is None:
                reserve_cover_lookup()
                url = f'{COVER_HOST}/b/isbn/{isbn}-M.jpg?default=false'
                try:
                    with requests.get(url, timeout=8, stream=True, headers={'User-Agent': 'IITD-Library-App-Prototype/1.0'}) as fetched:
                        if fetched.status_code == 404:
                            cached = (b'', '')
                        else:
                            fetched.raise_for_status()
                            if (urlparse(fetched.url).hostname not in ('covers.openlibrary.org', 'openlibrary.org') or
                                    not fetched.headers.get('content-type', '').lower().startswith('image/')):
                                cached = (b'', '')
                            else:
                                parts, size = [], 0
                                for part in fetched.iter_content(chunk_size=64 * 1024):
                                    size += len(part)
                                    if size > 1_000_000:
                                        parts = []
                                        break
                                    parts.append(part)
                                cached = (b''.join(parts), fetched.headers['content-type'].split(';', 1)[0]) if parts else (b'', '')
                except requests.RequestException:
                    return Response({'detail': 'Cover unavailable.'}, status=503)
                cache.set(key, cached, 7 * 24 * 60 * 60 if cached[0] else 24 * 60 * 60)
        finally:
            COVER_SLOTS.release()
    if not cached[0]:
        return Response({'detail': 'Cover not found.'}, status=404)
    response = HttpResponse(cached[0], content_type=cached[1])
    response['Cache-Control'] = 'public, max-age=604800'
    return response
