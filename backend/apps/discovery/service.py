import copy
import hashlib
import json
import logging
import time
import uuid
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from .models import SearchCache
from .providers import fetch_results, provider_identity, ProviderUnavailable

logger = logging.getLogger(__name__)
FRESH_SECONDS = 6 * 60 * 60


def search_key(query, page, page_size):
    return hashlib.sha256(json.dumps({
        'version': 2, 'provider': provider_identity(), 'query': query,
        'page': page, 'page_size': page_size, 'language': 'en', 'holdings_only': True,
    }, sort_keys=True).encode()).hexdigest()


def response_for(row, query, *, cached, stale):
    data = copy.deepcopy(row.payload)
    data['query'] = query
    data['meta'].update(cached=cached, stale=stale,
                        cached_at=row.cached_at.isoformat(),
                        cache_expires_at=row.expires_at.isoformat())
    return data


def search(query, page, page_size):
    key = search_key(query, page, page_size)
    token = uuid.uuid4().hex
    # A short lease collapses concurrent misses across Gunicorn workers without
    # holding a database transaction open during the upstream network request.
    for attempt in range(16):
        now = timezone.now()
        with transaction.atomic():
            SearchCache.objects.get_or_create(key=key)
            row = SearchCache.objects.select_for_update().get(key=key)
            if row.payload is not None and row.expires_at > now:
                return response_for(row, query, cached=True, stale=False)
            if not row.lease_until or row.lease_until <= now:
                row.lease_token = token
                row.lease_until = now + timedelta(seconds=45)
                row.save(update_fields=['lease_token', 'lease_until', 'touched_at'])
                break
        if attempt == 15:
            raise ProviderUnavailable('A search refresh is already in progress.')
        time.sleep(0.1)
    try:
        try:
            payload = fetch_results(query, page, page_size)
        except ProviderUnavailable:
            logger.warning('discovery provider_unavailable cache_fallback=%s', row.payload is not None)
            if row.payload is not None and row.cached_at >= timezone.now() - timedelta(days=30):
                return response_for(row, query, cached=True, stale=True)
            raise
        now = timezone.now()
        row.payload = payload
        row.cached_at = now
        row.expires_at = now + timedelta(seconds=FRESH_SECONDS)
        SearchCache.objects.filter(key=key, lease_token=token).update(
            payload=payload, cached_at=now, expires_at=row.expires_at, touched_at=now,
        )
        return response_for(row, query, cached=False, stale=False)
    finally:
        SearchCache.objects.filter(key=key, lease_token=token).update(lease_token='', lease_until=None)
