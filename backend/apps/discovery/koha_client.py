"""Read-only Koha catalogue transport; credentials never leave the backend."""
import hashlib
import json
import os
from urllib.parse import urlsplit

import requests
from django.core.cache import cache

from apps.library_api.koha import get_access_token, KohaError, configured


def source_key():
    return hashlib.sha256(json.dumps([
        os.getenv('KOHA_BASE_URL', '').rstrip('/'), os.getenv('koha_client_id', ''),
    ]).encode()).hexdigest()


class KohaCatalogueClient:
    def __init__(self):
        if not configured():
            raise KohaError('Koha catalogue connection is not configured.')
        self.base = os.environ['KOHA_BASE_URL'].rstrip('/')
        parts = urlsplit(self.base)
        if parts.scheme not in ('http', 'https') or not parts.hostname or parts.username or parts.query or parts.fragment:
            raise KohaError('Invalid Koha server configuration.')
        self.session = requests.Session()
        self.session.trust_env = False

    def get(self, path, params=None, embed=None, timeout=(3, 12), accept='application/json'):
        headers = {'Accept': accept, 'Authorization': 'Bearer ' + get_access_token()}
        if embed:
            headers['x-koha-embed'] = embed
        try:
            response = self.session.get(self.base + '/api/v1/' + path, params=params,
                                        headers=headers, timeout=timeout, allow_redirects=False)
            if response.status_code == 401:
                cache.delete('koha_access_token')
                headers['Authorization'] = 'Bearer ' + get_access_token()
                response = self.session.get(self.base + '/api/v1/' + path, params=params,
                                            headers=headers, timeout=timeout, allow_redirects=False)
            if response.status_code == 404:
                raise KohaRecordNotFound('Catalogue record was not found.')
            if response.status_code == 500:
                raise KohaSerializationError('Koha could not serialize this catalogue page as JSON.')
            expected = 'json' if accept == 'application/json' else 'xml'
            if response.status_code != 200 or expected not in response.headers.get('Content-Type', '').lower():
                raise KohaError('Koha did not return catalogue JSON.')
            if len(response.content) > 12 * 1024 * 1024:
                raise KohaError('Koha catalogue response exceeded safe bounds.')
            return response.json() if expected == 'json' else response.content
        except (requests.RequestException, ValueError) as exc:
            raise KohaError('Koha catalogue request failed.') from exc

    def close(self):
        self.session.close()


class KohaRecordNotFound(KohaError):
    pass


class KohaSerializationError(KohaError):
    pass
