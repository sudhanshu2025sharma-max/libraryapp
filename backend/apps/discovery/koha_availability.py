"""Refresh only copies for already indexed Koha books; no bibliography refetch."""
import copy
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

from django.db import close_old_connections, transaction
from django.utils import timezone

from apps.library_api.koha import KohaError
from .availability import normalize_koha_item, summary, unknown
from .koha_client import KohaCatalogueClient, source_key
from .models import KohaBook


def stale_or_unknown(snapshot):
    if snapshot and snapshot.get('checked_at'):
        value = copy.deepcopy(snapshot)
        value.update(stale=True, cached=True)
        return value
    return unknown('unavailable')


def book_availability(biblio_id):
    source, token, now = source_key(), uuid.uuid4().hex, timezone.now()
    with transaction.atomic():
        book = KohaBook.objects.select_for_update().get(source=source, biblio_id=biblio_id, active=True)
        if book.availability is not None and book.availability_expires_at and book.availability_expires_at > now:
            value = copy.deepcopy(book.availability)
            value['cached'] = True
            return value
        if book.availability_lease_until and book.availability_lease_until > now:
            return stale_or_unknown(book.availability)
        old = book.availability
        book.availability_lease, book.availability_lease_until = token, now + timedelta(seconds=30)
        book.save(update_fields=['availability_lease', 'availability_lease_until'])
    client, value, successful = None, None, False
    try:
        client = KohaCatalogueClient()
        items, truncated = [], False
        started = time.monotonic()
        for page in range(1, 11):
            if time.monotonic() - started > 8:
                truncated = True
                break
            raw = client.get(f'biblios/{biblio_id}/items',
                params={'_per_page': 100, '_page': page, '_order_by': '+item_id'},
                embed='_status,holding_library,checkout,transfer', timeout=(2, 4))
            if not isinstance(raw, list) or any(not isinstance(item, dict) for item in raw):
                raise KohaError('Invalid Koha item response.')
            for item in raw:
                public = normalize_koha_item(item)
                public['barcode'] = str(item['external_id']) if item.get('external_id') else None
                items.append(public)
            if len(raw) < 100:
                break
        else:
            truncated = True
        value = summary(items, 'koha')
        value.update(total_copies=len(items), available_copies=sum(item['status'] == 'available' for item in items), truncated=truncated)
        if not items:
            value.update(status='unknown', label='No copy information supplied', reason='no_copies')
        elif truncated and value['status'] != 'available':
            value.update(status='unknown', label='Some copies could not be checked')
        successful = True
    except KohaError:
        value = stale_or_unknown(old)
    finally:
        if client:
            client.close()
        # Keep the last successful observation for outage fallback. Failures get
        # a short shared backoff without extending the snapshot's checked time.
        if value is not None:
            KohaBook.objects.filter(pk=book.pk, availability_lease=token).update(
                availability=value, availability_expires_at=timezone.now() + timedelta(seconds=60 if successful else 10),
                availability_lease='', availability_lease_until=None)
        else:
            KohaBook.objects.filter(pk=book.pk, availability_lease=token).update(
                availability_lease='', availability_lease_until=None)
    return value


def batch_availability(books):
    ids = [book.biblio_id for book in books]
    def lookup(biblio_id):
        close_old_connections()
        try:
            try:
                value = book_availability(biblio_id)
            except KohaBook.DoesNotExist:
                value = unknown('record_not_found')
            return {'id': f'koha:{biblio_id}', 'availability': value}
        finally:
            close_old_connections()
    with ThreadPoolExecutor(max_workers=3) as pool:
        return list(pool.map(lookup, ids[:10]))
