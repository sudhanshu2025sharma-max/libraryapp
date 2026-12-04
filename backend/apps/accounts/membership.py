"""Koha is consulted for uncached identities and explicit staff synchronization only."""
import json
import os
from datetime import date, timedelta
import requests
from django.utils import timezone
from apps.library_api.koha import get_access_token


class KohaUnavailable(Exception):
    pass


def koha_request(method, path, **kwargs):
    try:
        with requests.Session() as session:
            session.trust_env = False
            result = session.request(method, os.environ['KOHA_BASE_URL'].rstrip('/') + '/api/v1/' + path, headers={'Authorization': 'Bearer ' + get_access_token()}, timeout=12, **kwargs)
            result.raise_for_status()
            return result.json() if result.content else None
    except (requests.RequestException, ValueError, KeyError) as exc:
        raise KohaUnavailable('Koha could not complete the request.') from exc


def lookup(identity):
    rows = koha_request('GET', 'patrons', params={'q': json.dumps({'cardnumber': identity.entry_number}), '_per_page': 2})
    if not isinstance(rows, list) or len(rows) > 1:
        raise KohaUnavailable('Ambiguous Koha patron match.')
    return rows[0] if rows else None


def persist(identity, patron):
    if str(patron.get('cardnumber', '')).strip().upper() != identity.entry_number.upper():
        raise KohaUnavailable('Koha card number does not match verified identity.')
    identity.patron_id = str(patron['patron_id'])
    identity.valid_till = date.fromisoformat(patron['expiry_date']) if patron.get('expiry_date') else None
    identity.koha_data = {k: patron.get(k) for k in ('patron_id', 'cardnumber', 'category_id', 'library_id', 'firstname', 'surname', 'expiry_date', 'date_enrolled', 'restricted', 'patron_card_lost')}
    identity.koha_checked_at = timezone.now()
    identity.save(update_fields=['patron_id', 'valid_till', 'koha_data', 'koha_checked_at'])


def resolve(identity):
    # Confirmed patrons use locally stored validity. Negative results expire so
    # accounts created directly by library staff can be discovered on sign-in.
    if identity.koha_checked_at and (
        identity.patron_id
        or identity.koha_checked_at > timezone.now() - timedelta(hours=6)
    ):
        return
    patron = lookup(identity)
    if patron:
        persist(identity, patron)
    else:
        identity.koha_checked_at = timezone.now()
        identity.save(update_fields=['koha_checked_at'])


def provision(registration):
    identity = registration.identity
    patron = lookup(identity)
    if not patron:
        details = registration.details
        name = details['full_name'].split(' ', 1)
        payload = {'cardnumber': identity.entry_number, 'userid': identity.subject, 'firstname': name[0] if len(name) > 1 else '', 'surname': name[-1], 'email': details['email'], 'phone': details['mobile_number'], 'date_of_birth': details['date_of_birth'], 'address': details['address'], 'category_id': registration.category, 'library_id': os.environ['KOHA_LIBRARY_ID']}
        patron = koha_request('POST', 'patrons', json=payload)
    persist(identity, patron)
    registration.status = 'active'
    registration.save(update_fields=['status', 'updated_at'])
