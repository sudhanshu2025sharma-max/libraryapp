import hashlib
from urllib.parse import urljoin, urlparse

import requests

from django.conf import settings
from django.core.cache import cache
from django.core.paginator import Paginator
from django.db.models import Q
from django.http import HttpResponse
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import NewArrival


def cover_url(item):
    path = item.cover_image.strip()
    if path.startswith(('https://', 'http://')):
        return path
    if path and settings.WEBSITE_MEDIA_BASE_URL:
        return urljoin(settings.WEBSITE_MEDIA_BASE_URL.rstrip('/') + '/', path.lstrip('/'))
    return None


def summary(item):
    return {
        'id': item.id,
        'title': item.title,
        'author': item.author,
        'publisher': item.publisher,
        'publication_year': item.publication_year,
        'category': item.category,
        'arrival_date': item.arrival_date.isoformat() if item.arrival_date else None,
        'cover_url': cover_url(item),
    }


@api_view(['GET'])
def list_arrivals(request):
    query = str(request.query_params.get('q', '')).strip()[:80]
    try:
        page_number = max(1, int(request.query_params.get('page', 1)))
    except (TypeError, ValueError):
        page_number = 1
    version = cache.get('new_arrivals_version', 'initial')
    query_key = hashlib.sha256(query.casefold().encode()).hexdigest()[:16]
    key = f'arrivals:list:{version}:{page_number}:{query_key}'
    payload = cache.get(key)
    if payload is None:
        items = NewArrival.objects.filter(is_active=True)
        if query:
            items = items.filter(
                Q(title__icontains=query) | Q(author__icontains=query) |
                Q(publisher__icontains=query) | Q(subject__icontains=query) |
                Q(category__icontains=query)
            )
        items = items.order_by('-arrival_date', '-id')
        page = Paginator(items, 12).get_page(page_number)
        payload = {
            'results': [summary(item) for item in page.object_list],
            'page': page.number,
            'has_next': page.has_next(),
            'total': page.paginator.count,
        }
        cache.set(key, payload, 300)
    return Response(payload)


@api_view(['GET'])
def detail_arrival(request, arrival_id):
    version = cache.get('new_arrivals_version', 'initial')
    key = f'arrivals:detail:{version}:{arrival_id}'
    payload = cache.get(key)
    if payload is None:
        item = NewArrival.objects.filter(pk=arrival_id, is_active=True).first()
        if item is None:
            return Response({'detail': 'New arrival not found.'}, status=404)
        payload = {
            **summary(item),
            'isbn': item.isbn,
            'call_number': item.full_call_number or item.call_number,
            'barcode': item.barcode,
            'edition': item.edition,
            'location': item.location,
            'physical_description': item.physical_desc,
            'place_of_publication': item.place_of_publication,
            'series': item.series,
            'subjects': item.subject,
            'general_note': item.general_note,
            'index_info': item.index_info,
            'opac_url': item.opac_url or item.opac_link,
            'publisher_url': item.publisher_url,
        }
        cache.set(key, payload, 600)
    return Response(payload)


@api_view(['GET'])
def arrival_cover(request, arrival_id):
    """Serve a small, cached website cover through the app's existing API connection."""
    version = cache.get('new_arrivals_version', 'initial')
    key = f'arrivals:cover:{version}:{arrival_id}'
    cached = cache.get(key)
    if cached is None:
        item = NewArrival.objects.filter(pk=arrival_id, is_active=True).only('cover_image').first()
        if item is None or not item.cover_image:
            return Response({'detail': 'Cover not found.'}, status=404)
        url = cover_url(item)
        base = urlparse(settings.WEBSITE_MEDIA_BASE_URL)
        target = urlparse(url or '')
        if not url or target.hostname != base.hostname or target.scheme not in ('http', 'https'):
            return Response({'detail': 'Cover not available.'}, status=404)
        try:
            with requests.get(url, timeout=8, allow_redirects=True, stream=True) as fetched:
                fetched.raise_for_status()
                if (urlparse(fetched.url).hostname != base.hostname or
                        not fetched.headers.get('content-type', '').lower().startswith('image/')):
                    return Response({'detail': 'Cover not available.'}, status=404)
                parts = []
                size = 0
                for part in fetched.iter_content(chunk_size=64 * 1024):
                    size += len(part)
                    if size > 2_000_000:
                        return Response({'detail': 'Cover is too large.'}, status=404)
                    parts.append(part)
                cached = (b''.join(parts), fetched.headers['content-type'].split(';', 1)[0])
        except requests.RequestException:
            return Response({'detail': 'Cover unavailable.'}, status=503)
        cache.set(key, cached, 24 * 60 * 60)
    response = HttpResponse(cached[0], content_type=cached[1])
    response['Cache-Control'] = 'public, max-age=86400'
    return response
