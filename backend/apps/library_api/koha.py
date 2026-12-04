import os
from urllib.parse import urljoin

import requests
from django.core.cache import cache


class KohaError(Exception):
    pass


def configured():
    return bool(os.getenv('KOHA_BASE_URL') and os.getenv('koha_client_id') and os.getenv('koha_client_secret'))


def get_access_token():
    if not configured():
        raise KohaError('Koha server URL is not configured')
    token = cache.get('koha_access_token')
    if token:
        return token
    base_url = os.environ['KOHA_BASE_URL'].rstrip('/') + '/'
    try:
        response = requests.post(
            urljoin(base_url, 'api/v1/oauth/token'),
            data={'grant_type': 'client_credentials'},
            auth=(os.environ['koha_client_id'], os.environ['koha_client_secret']),
            timeout=8,
            proxies={'http': '', 'https': ''},
        )
        response.raise_for_status()
        if 'json' not in response.headers.get('content-type', '').lower():
            raise KohaError('Koha OAuth endpoint returned a non-JSON response. Check the base URL and VM proxy.')
        payload = response.json()
        token = payload['access_token']
        cache.set('koha_access_token', token, max(30, int(payload.get('expires_in', 3600)) - 60))
        return token
    except (requests.RequestException, ValueError, KeyError) as exc:
        raise KohaError('Could not authenticate with Koha') from exc


def get_libraries():
    base_url = os.environ['KOHA_BASE_URL'].rstrip('/') + '/'
    try:
        response = requests.get(
            urljoin(base_url, 'api/v1/libraries'),
            headers={'Authorization': f'Bearer {get_access_token()}'},
            timeout=8,
            proxies={'http': '', 'https': ''},
        )
        response.raise_for_status()
        return response.json()
    except (requests.RequestException, ValueError) as exc:
        raise KohaError('Could not retrieve libraries from Koha') from exc

