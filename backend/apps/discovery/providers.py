"""Summon transports. No browser cookies, SAML credentials, or HTML replay."""
import base64
import hashlib
import hmac
import json
import logging
import time
from email.utils import formatdate
from urllib.parse import urlsplit

import requests
from django.conf import settings

from .normalization import normalize_response

logger = logging.getLogger(__name__)


class ProviderUnavailable(Exception):
    pass


class ProviderConfigurationError(Exception):
    pass


class ProviderQueryError(Exception):
    pass


def provider_identity():
    # Changing tenant, credentials, or adapter cannot reuse another index's cache.
    config = [settings.DISCOVERY_PROVIDER, settings.SUMMON_BROWSER_URL,
              settings.SUMMON_API_URL, settings.SUMMON_ACCESS_ID,
              settings.SUMMON_CLIENT_KEY, settings.SUMMON_SECRET_KEY,
              settings.SUMMON_BROWSER_ENABLED, settings.SUMMON_PAGE_URL]
    config.extend([settings.SUMMON_PAGE_URL, bool(settings.SUMMON_PAGE_PROXY)])
    return hashlib.sha256(json.dumps(config).encode()).hexdigest()


def signed_headers(url, params, date=None):
    parts = urlsplit(url)
    date = date or formatdate(usegmt=True)
    query = '&'.join(sorted(f'{key}={value}' for key, value in params.items()))
    message = '\n'.join(['application/json', date, parts.netloc, parts.path, query, ''])
    digest = base64.b64encode(hmac.new(
        settings.SUMMON_SECRET_KEY.encode(), message.encode(), hashlib.sha1,
    ).digest()).decode()
    identity = settings.SUMMON_ACCESS_ID
    if settings.SUMMON_CLIENT_KEY:
        identity += ';' + settings.SUMMON_CLIENT_KEY
    return {'Accept': 'application/json', 'x-summon-date': date,
            'Authorization': f'Summon {identity};{digest}'}


def fetch_results(query, page, page_size):
    provider = settings.DISCOVERY_PROVIDER
    if provider == 'summon_page':
        from .page_provider import fetch_page_results
        return fetch_page_results(query, page, page_size)
    if provider == 'summon_browser':
        if not settings.SUMMON_BROWSER_ENABLED:
            raise ProviderConfigurationError('Browser integration needs institutional approval.')
        url = settings.SUMMON_BROWSER_URL
        params = {'q': query, 'pn': str(page), 'ps': str(page_size), 'ho': 't',
                  'include.ft.matches': 'f', 'l': 'en'}
        headers = {'Accept': 'application/json'}
    elif provider == 'summon_api':
        if not settings.SUMMON_ACCESS_ID or not settings.SUMMON_SECRET_KEY:
            raise ProviderConfigurationError('Summon Search API credentials are missing.')
        url = settings.SUMMON_API_URL
        params = {'s.q': query, 's.pn': str(page), 's.ps': str(page_size),
                  's.ho': 't', 's.include.ft.matches': 'f', 's.l': 'en', 's.hl': 'f'}
        headers = signed_headers(url, params)
    else:
        raise ProviderConfigurationError('Unknown discovery provider.')
    parts = urlsplit(url)
    if parts.scheme != 'https' or not parts.hostname or parts.username or parts.query or parts.fragment:
        raise ProviderConfigurationError('A fixed HTTPS provider URL is required.')

    started = time.monotonic()
    try:
        # A new, stateless request each time: no persisted session cookies.
        with requests.get(url, params=params, headers=headers, timeout=(3, 8),
                          allow_redirects=False, stream=True) as response:
            status = response.status_code
            if status in (401, 403) or 300 <= status < 400:
                raise ProviderConfigurationError('Provider denied access or requires a session.')
            if status == 400:
                raise ProviderQueryError('Please simplify your search and try again.')
            if status == 429 or status >= 500:
                raise ProviderUnavailable('Provider unavailable.')
            if status != 200 or 'application/json' not in response.headers.get('Content-Type', '').lower():
                raise ProviderConfigurationError('Provider did not return the expected JSON API response.')
            body = bytearray()
            for chunk in response.iter_content(65536):
                body.extend(chunk)
                if len(body) > 3 * 1024 * 1024 or time.monotonic() - started > 15:
                    raise ProviderUnavailable('Provider response exceeded safe bounds.')
            try:
                raw = json.loads(body)
            except (ValueError, UnicodeDecodeError) as exc:
                raise ProviderUnavailable('Invalid provider response.') from exc
        return normalize_response(raw, query, page, page_size, provider)
    except requests.RequestException as exc:
        # Never log request URLs, queries, credentials, or session headers.
        raise ProviderUnavailable('Provider connection failed.') from exc
    finally:
        logger.info('discovery provider=%s elapsed_ms=%d', provider,
                    (time.monotonic() - started) * 1000)
