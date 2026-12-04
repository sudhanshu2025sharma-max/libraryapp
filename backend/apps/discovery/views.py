import logging
import unicodedata

from django.conf import settings
from django.db import DatabaseError
from django.shortcuts import get_object_or_404
from django.http import Http404
from rest_framework.decorators import api_view, throttle_classes
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from .limiting import guest_wait, RATE_MESSAGE
from .providers import ProviderConfigurationError, ProviderQueryError, ProviderUnavailable
from .service import search, search_key
from .models import SearchCache
from .availability import availability_for_results

logger = logging.getLogger(__name__)
UNAVAILABLE_MESSAGE = 'Library discovery is temporarily unavailable. Please try again shortly.'


class AuthenticatedProtection(UserRateThrottle):
    def get_cache_key(self, request, view):
        if not request.user.is_authenticated:
            return None
        return super().get_cache_key(request, view)


def parameters(request):
    params = request.query_params
    if any(len(params.getlist(key)) != 1 for key in params) or set(params) - {'q', 'page'}:
        raise ValueError('Use one q and one page parameter.')
    raw = params.get('q', '')
    query = ' '.join(unicodedata.normalize('NFKC', raw).split())
    if len(raw) > 1000 or not 2 <= len(query) <= 200 or any(
        unicodedata.category(char).startswith('C') for char in query
    ):
        raise ValueError('Enter a search between 2 and 200 characters.')
    page_raw = params.get('page', '1')
    if not page_raw.isascii() or not page_raw.isdigit() or len(page_raw) > 5 or not 1 <= int(page_raw) <= 10000:
        raise ValueError('Page must be a number between 1 and 10000.')
    return query, int(page_raw)


@api_view(['GET'])
@throttle_classes([AuthenticatedProtection])
def search_view(request):
    # Preserve authenticated infrastructure protection; guests use the atomic limiter.
    try:
        query, page = parameters(request)
    except ValueError as exc:
        return Response({'detail': str(exc)}, status=400)
    try:
        wait = guest_wait(request)
        if wait:
            return Response({'detail': RATE_MESSAGE}, status=429,
                            headers={'Retry-After': str(wait), 'Cache-Control': 'no-store'})
        if settings.DISCOVERY_PROVIDER == 'koha':
            from .koha_index import local_search
            data = local_search(query, page, 10)
        else:
            data = search(query, page, 10)
        # Cached copy observations are never silently relabelled as current.
        from .availability import fresh_snapshot
        for resource in data['results']:
            value = resource.get('availability')
            if value and value.get('checked_at') and not fresh_snapshot(value):
                value.update(stale=True, cached=True)
        return Response(data, headers={'Cache-Control': 'no-store'})
    except ProviderQueryError as exc:
        return Response({'detail': str(exc)}, status=400)
    except (ProviderUnavailable, ProviderConfigurationError) as exc:
        logger.warning('discovery failed type=%s', type(exc).__name__)
        return Response({'detail': UNAVAILABLE_MESSAGE}, status=503, headers={'Retry-After': '30'})
    except (DatabaseError, ImportError):
        logger.error('discovery shared state unavailable')
        return Response({'detail': UNAVAILABLE_MESSAGE}, status=503)
    except Exception as exc:
        # Redis exception types are optional when using the PostgreSQL backend.
        if type(exc).__module__.startswith('redis.'):
            logger.error('discovery Redis limiter unavailable; request denied')
            return Response({'detail': UNAVAILABLE_MESSAGE}, status=503)
        raise


@api_view(['GET'])
@throttle_classes([AuthenticatedProtection])
def availability_view(request):
    try:
        query, page = parameters(request)
    except ValueError as exc:
        return Response({'detail': str(exc)}, status=400)
    try:
        wait = guest_wait(request, bucket='availability')
        if wait:
            return Response({'detail': RATE_MESSAGE}, status=429,
                            headers={'Retry-After': str(wait), 'Cache-Control': 'no-store'})
        if settings.DISCOVERY_PROVIDER == 'koha':
            from .koha_index import matching_books
            from .koha_availability import batch_availability
            books = list(matching_books(query)[(page - 1) * 10:page * 10])
            return Response({'results': batch_availability(books)}, headers={'Cache-Control': 'no-store'})
        # Look up only records in an actual provider search result, never a
        # client-supplied Koha URL or unverified bibliographic identifier.
        row = SearchCache.objects.filter(key=search_key(query, page, 10), payload__isnull=False).first()
        if not row:
            return Response({'detail': 'Search again before checking copy availability.'}, status=404)
        return Response({'results': availability_for_results(row.payload['results'])},
                        headers={'Cache-Control': 'no-store'})
    except (DatabaseError, ImportError):
        return Response({'detail': 'Copy availability could not be checked.'}, status=503)
    except Exception as exc:
        if type(exc).__module__.startswith('redis.'):
            return Response({'detail': 'Copy availability could not be checked.'}, status=503)
        raise


@api_view(['GET'])
@throttle_classes([AuthenticatedProtection])
def book_detail_view(request, biblio_id):
    from .models import KohaBook
    from .koha_index import book_data
    from .koha_client import source_key
    book = KohaBook.objects.filter(source=source_key(), biblio_id=biblio_id, active=True).first()
    if not book:
        raise Http404('This book is no longer in the library catalogue.')
    return Response(book_data(book, detailed=True), headers={'Cache-Control': 'no-store'})


@api_view(['GET'])
@throttle_classes([AuthenticatedProtection])
def book_availability_view(request, biblio_id):
    from .models import KohaBook
    from .koha_client import source_key
    from .koha_availability import book_availability
    get_object_or_404(KohaBook, source=source_key(), biblio_id=biblio_id, active=True)
    try:
        wait = guest_wait(request, bucket='availability')
        if wait:
            return Response({'detail': RATE_MESSAGE}, status=429, headers={'Retry-After': str(wait)})
        return Response(book_availability(biblio_id), headers={'Cache-Control': 'no-store'})
    except DatabaseError:
        return Response({'detail': 'Copy availability could not be checked.'}, status=503)
    except Exception as exc:
        if type(exc).__module__.startswith('redis.'):
            return Response({'detail': 'Copy availability could not be checked.'}, status=503)
        raise


@api_view(['GET'])
def book_cover_view(request, biblio_id):
    from .models import KohaBook
    from .koha_client import source_key
    from .koha_index import isbn_values
    from .covers import catalogue_cover
    book = get_object_or_404(KohaBook, source=source_key(), biblio_id=biblio_id, active=True)
    identifiers = isbn_values(book.metadata.get('isbn', ''))
    if not identifiers:
        raise Http404('Cover not found.')
    return catalogue_cover(identifiers)
