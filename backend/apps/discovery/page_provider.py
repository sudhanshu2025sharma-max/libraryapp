"""Load the public search URL and capture its JSON, matching the supplied prototype."""
import logging
import os
import time
from urllib.parse import parse_qs, urlencode, urlsplit, unquote

from django.conf import settings

from .normalization import normalize_response
from .providers import ProviderConfigurationError, ProviderUnavailable

logger = logging.getLogger(__name__)


def search_response_matches(url, base_url, query, page):
    parts, base = urlsplit(url), urlsplit(base_url)
    params = parse_qs(parts.query)
    return (parts.scheme == 'https' and parts.netloc == base.netloc and
            parts.path.rstrip('/') == '/api/search' and
            params.get('q') == [query] and params.get('pn', ['1']) == [str(page)])


def fetch_page_results(query, page_num, page_size):
    from playwright.sync_api import sync_playwright, Error as BrowserError

    base_url = settings.SUMMON_PAGE_URL.rstrip('/')
    parts = urlsplit(base_url)
    if parts.scheme != 'https' or parts.username or parts.password or parts.query or parts.fragment:
        raise ProviderConfigurationError('A fixed HTTPS search page URL is required.')
    target = base_url + '/#!/search?' + urlencode({
        'pn': page_num, 'ps': page_size, 'ho': 't', 'include.ft.matches': 'f', 'l': 'en', 'q': query,
    })
    # This is a genuine ephemeral browser context. No replayed cookies,
    # anti-detection flags, or alternative authentication are used.
    os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(settings.BASE_DIR.parent / '.setup/playwright-browsers'))
    launch = {'headless': True, 'timeout': 10000}
    if settings.SUMMON_PAGE_PROXY:
        proxy = urlsplit(settings.SUMMON_PAGE_PROXY)
        if proxy.scheme not in ('http', 'https', 'socks5') or not proxy.hostname:
            raise ProviderConfigurationError('Invalid browser proxy configuration.')
        launch['proxy'] = {'server': f'{proxy.scheme}://{proxy.hostname}:{proxy.port or 3128}'}
        if proxy.username:
            launch['proxy'].update(username=unquote(proxy.username), password=unquote(proxy.password or ''))
    started = time.monotonic()
    captured_availability = []
    try:
        with sync_playwright() as runtime:
            browser = runtime.chromium.launch(**launch)
            try:
                context = browser.new_context(viewport={'width': 1280, 'height': 800}, accept_downloads=False)
                page = context.new_page()

                def collect_availability(response):
                    host = urlsplit(response.url).hostname or ''
                    if host not in (parts.hostname, 'api.summon.serialssolutions.com'):
                        return
                    if response.status != 200 or 'json' not in response.headers.get('content-type', ''):
                        return
                    if 'availab' not in urlsplit(response.url).path.lower():
                        return
                    try:
                        raw = response.json()
                        if isinstance(raw, dict):
                            values = raw.get('availabilityItems', raw.get('availability_items', []))
                            if isinstance(values, list):
                                captured_availability.extend(values[:100])
                        elif isinstance(raw, list):
                            captured_availability.extend(raw[:100])
                    except (ValueError, BrowserError):
                        pass

                page.on('response', collect_availability)
                with page.expect_response(
                    lambda response: search_response_matches(response.url, base_url, query, page_num),
                    timeout=20000,
                ) as capture:
                    navigation = page.goto(target, wait_until='domcontentloaded', timeout=20000)
                    if navigation and navigation.status in (401, 403, 429):
                        raise ProviderUnavailable('Search page is not available.')
                response = capture.value
                if response.status != 200 or 'json' not in response.headers.get('content-type', ''):
                    raise ProviderUnavailable('Search page did not load a JSON search response.')
                body = response.body()
                if len(body) > 3 * 1024 * 1024:
                    raise ProviderUnavailable('Search response exceeded safe bounds.')
                import json
                try:
                    raw = json.loads(body)
                except (ValueError, UnicodeDecodeError) as exc:
                    raise ProviderUnavailable('Invalid search JSON.') from exc
                result = normalize_response(raw, query, page_num, page_size, 'summon_page')
                if any(item.get('availability_id') for item in result['results']):
                    # Allow the page's ordinary catalogue availability request to
                    # finish. Search cards are never parsed from rendered HTML.
                    wanted = {item['availability_id'] for item in result['results'] if item.get('availability_id')}
                    until = time.monotonic() + 4
                    while time.monotonic() < until:
                        received = {str(item.get('id')) for item in captured_availability if isinstance(item, dict)}
                        if wanted <= received:
                            break
                        page.wait_for_timeout(200)
                from .availability import attach_page_availability
                attach_page_availability(result['results'], captured_availability)
                return result
            finally:
                browser.close()
    except BrowserError as exc:
        logger.warning('discovery page_browser_failed type=%s', type(exc).__name__)
        raise ProviderUnavailable('Search page could not load its JSON response.') from exc
    finally:
        logger.info('discovery provider=summon_page elapsed_ms=%d', (time.monotonic() - started) * 1000)
