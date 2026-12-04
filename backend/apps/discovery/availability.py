"""Public copy status only. Never return checkout/patron objects to the phone."""
import copy
import hashlib
import json
import logging
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import requests
from django.conf import settings
from django.core.cache import cache
from django.utils import timezone

from apps.library_api.koha import configured, get_access_token, KohaError
from .normalization import text, first

logger = logging.getLogger(__name__)
STATUS_LABELS = {
    'available': 'Available in library', 'unavailable': 'Not currently available',
    'possibly_available': 'Check with the library', 'unknown': 'Availability not confirmed',
}


def unknown(reason='unavailable'):
    return {'status': 'unknown', 'label': STATUS_LABELS['unknown'], 'source': None,
            'checked_at': None, 'stale': False, 'cached': False, 'items': [], 'reason': reason}


def summary(items, source):
    statuses = [item['status'] for item in items]
    status = ('available' if 'available' in statuses else
              'possibly_available' if 'possibly_available' in statuses else
              'unavailable' if statuses and all(value == 'unavailable' for value in statuses) else 'unknown')
    return {'status': status, 'label': STATUS_LABELS[status], 'source': source,
            'checked_at': timezone.now().isoformat(), 'stale': False,
            'cached': False, 'items': items, 'reason': None}


def fresh_snapshot(value):
    if not isinstance(value, dict) or not value.get('checked_at'):
        return False
    try:
        stamp = datetime.fromisoformat(value['checked_at'])
        return timezone.is_aware(stamp) and timezone.now() - timedelta(seconds=60) <= stamp <= timezone.now()
    except (ValueError, TypeError):
        return False


def attach_page_availability(results, captured):
    """Summon's ordinary availability XHR reports the catalogue's copy statuses."""
    by_id = {}
    for entry in captured:
        if not isinstance(entry, dict) or not isinstance(entry.get('availabilities'), list):
            continue
        items = []
        for value in entry['availabilities'][:100]:
            if not isinstance(value, dict):
                continue
            status = {'available': 'available', 'not available': 'unavailable',
                      'possibly available': 'possibly_available', 'unknown': 'unknown'}.get(value.get('status'), 'unknown')
            items.append({'status': status, 'label': text(value.get('statusMessage') or value.get('status_message')) or STATUS_LABELS[status],
                          'location': text(value.get('location') or value.get('locationString') or value.get('location_string')) or None,
                          'call_number': text(value.get('callNumber') or value.get('call_number')) or None,
                          'due_date': None, 'display': text(value.get('displayString') or value.get('display_string')) or None})
        if items:
            by_id[str(entry.get('id'))] = summary(items, 'summon_catalogue')
    for resource in results:
        resource['availability'] = by_id.get(resource.get('availability_id'), unknown('not_supplied'))


def normalize_koha_item(item):
    """Use Koha's item status, plus explicit loan/restriction flags; missing != zero."""
    explicit = item.get('_status')
    if isinstance(explicit, dict):
        explicit = explicit.get('status')
    statuses = explicit if isinstance(explicit, list) else [explicit]
    statuses = {value.lower() for value in statuses if isinstance(value, str)}
    status = 'unknown'
    label = STATUS_LABELS[status]
    if item.get('withdrawn'):
        status, label = 'unavailable', 'Withdrawn'
    elif item.get('lost_status'):
        status, label = 'unavailable', 'Lost or missing'
    elif item.get('damaged_status'):
        status, label = 'unavailable', 'Damaged'
    elif item.get('checked_out_date') or item.get('checkout'):
        status, label = 'unavailable', 'On loan'
    elif item.get('effective_not_for_loan_status') or item.get('not_for_loan_status'):
        status, label = 'unavailable', 'Not for loan'
    elif item.get('restricted_status'):
        status, label = 'unavailable', 'Restricted access'
    elif item.get('transfer'):
        status, label = 'unavailable', 'In transit'
    elif statuses - {'available'}:
        labels = {'checked_out': 'On loan', 'local_use': 'In-library use',
                  'in_transit': 'In transit', 'lost': 'Lost or missing',
                  'withdrawn': 'Withdrawn', 'damaged': 'Damaged',
                  'not_for_loan': 'Not for loan', 'on_hold': 'On hold',
                  'recalled': 'Recalled', 'restricted': 'Restricted access',
                  'in_bundle': 'Part of a bundle'}
        blocked = [labels[key] for key in labels if key in statuses]
        if blocked:
            status, label = 'unavailable', ' · '.join(blocked)
    elif statuses == {'available'}:
        status, label = 'available', STATUS_LABELS['available']
    # Never infer availability merely from has_fulltext, collection membership,
    # or an absent checkout field. Koha must explicitly report available.
    location = item.get('holding_library')
    location = location.get('name') if isinstance(location, dict) else item.get('holding_library_id')
    shelf = text(item.get('location'))
    checkout = item.get('checkout')
    return {'status': status, 'label': label,
            'location': ' · '.join(filter(None, [text(location), shelf])) or None,
            'call_number': text(item.get('callnumber')) or None,
            'due_date': text(checkout.get('due_date')) if isinstance(checkout, dict) else None,
            'display': None}


def same_record(resource, biblio):
    def isbn(value):
        return re.sub(r'[^0-9Xx]', '', value or '').upper()
    wanted = {isbn(value) for value in resource.get('isbns', []) if isbn(value)}
    returned = {isbn(value) for value in re.split(r'[;|]', biblio.get('isbn') or '') if isbn(value)}
    if wanted and returned:
        return bool(wanted & returned)
    def title(value):
        return re.sub(r'\W+', '', text(value).split(':')[0]).casefold()
    return bool(title(resource.get('title')) and title(resource.get('title')) == title(biblio.get('title')))


def lookup_koha(resource):
    availability_id = resource.get('availability_id') or ''
    match = re.fullmatch(re.escape(settings.DISCOVERY_KOHA_SOURCE) + r'\s+(\d{1,10})', availability_id)
    if not match or not configured():
        return unknown('not_supplied' if not match else 'not_configured')
    import os
    base = os.environ['KOHA_BASE_URL'].rstrip('/')
    key = 'discovery:koha:' + hashlib.sha256(json.dumps([
        base, resource.get('id'), resource.get('isbns'), resource.get('title'),
    ], sort_keys=True).encode()).hexdigest()
    stored = cache.get(key)
    if stored is not None:
        stored = copy.deepcopy(stored)
        stored['cached'] = True
        return stored
    value = unknown('unavailable')
    try:
        headers = {'Authorization': 'Bearer ' + get_access_token(), 'Accept': 'application/json'}
        record_url = f'{base}/api/v1/biblios/{match.group(1)}'
        response = requests.get(record_url, headers=headers, timeout=(2, 3),
                                proxies={'http': '', 'https': ''}, allow_redirects=False)
        if response.status_code == 404:
            value = unknown('record_not_found')
        else:
            response.raise_for_status()
            biblio = response.json()
            if not isinstance(biblio, dict) or not same_record(resource, biblio):
                value = unknown('record_mismatch')
            else:
                response = requests.get(record_url + '/items', params={'_per_page': 100},
                                        headers={**headers, 'x-koha-embed': '_status,holding_library,checkout,transfer'},
                                        timeout=(2, 3), proxies={'http': '', 'https': ''}, allow_redirects=False)
                response.raise_for_status()
                items = response.json()
                if isinstance(items, list) and all(isinstance(item, dict) for item in items):
                    value = summary([normalize_koha_item(item) for item in items[:100]], 'koha') if items else unknown('no_copies')
    except (requests.RequestException, KohaError, ValueError, KeyError):
        logger.warning('discovery koha_availability_unavailable')
    cache.set(key, value, 60 if value.get('checked_at') else 10)
    return value


def availability_for_results(resources):
    def lookup(resource):
        snapshot = resource.get('availability')
        if fresh_snapshot(snapshot):
            return {'id': resource['id'], 'availability': snapshot}
        value = lookup_koha(resource)
        if value['status'] == 'unknown' and isinstance(snapshot, dict) and snapshot.get('checked_at'):
            # Retain the last observation, but never present an expired report as
            # a currently available copy.
            value = copy.deepcopy(snapshot)
            value.update(stale=True, cached=True, label='Last reported: ' + value['label'])
        return {'id': resource['id'], 'availability': value}
    with ThreadPoolExecutor(max_workers=3) as pool:
        return list(pool.map(lookup, resources[:10]))
