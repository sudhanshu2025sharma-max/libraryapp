"""Server-side OAuth bridge for the native sign-in form. Never persists credentials."""
import re
import secrets
from urllib.parse import urlparse, parse_qs
import requests
from django.conf import settings


class SignInError(Exception):
    pass


def authenticate(identifier, password):
    state = secrets.token_urlsafe(32)
    params = {'client_id': settings.OAUTH_CLIENT_ID, 'redirect_uri': settings.OAUTH_REDIRECT_URI, 'response_type': 'code', 'state': state}
    original_identifier = identifier
    with requests.Session() as session:
        session.trust_env = False
        if '@' in identifier:
            # Resolve the full email; do not infer the User ID from its local part.
            from .models import Identity
            cached = Identity.objects.filter(directory__email__iexact=identifier).first()
            if cached:
                identifier = cached.subject
            else:
                directory = session.get(settings.OAUTH_BASE_URL + '/oauth/userinfo/', params={'user_id': identifier}, timeout=8)
                directory.raise_for_status()
                match_profile = directory.json()
                if str(match_profile.get('email', '')).lower() != identifier.lower() or not match_profile.get('user_id'):
                    raise SignInError('No matching institutional email found. Verify your email or use your User ID.')
                identifier = str(match_profile['user_id'])
        page = session.get(settings.OAUTH_BASE_URL + '/oauth/authorize/', params=params, timeout=8)
        page.raise_for_status()
        match = re.search(r'name=[\"\x27]csrfmiddlewaretoken[\"\x27]\s+value=[\"\x27]([^\"\x27]+)', page.text)
        result = session.post(settings.OAUTH_BASE_URL + '/oauth/authorize/', data={**params, 'username': identifier, 'password': password, 'csrfmiddlewaretoken': match.group(1) if match else ''}, headers={'Referer': page.url}, allow_redirects=False, timeout=12)
        location = result.headers.get('Location', '')
        parsed = urlparse(location)
        expected = urlparse(settings.OAUTH_REDIRECT_URI)
        query = parse_qs(parsed.query)
        if (parsed.scheme, parsed.netloc, parsed.path) != (expected.scheme, expected.netloc, expected.path) or query.get('state') != [state] or not query.get('code'):
            raise SignInError('No matching account found. Verify your User ID or Email and password, or use guest access.')
        result = session.post(settings.OAUTH_BASE_URL + '/oauth/token/', data={'grant_type': 'authorization_code', 'code': query['code'][0], 'client_id': settings.OAUTH_CLIENT_ID, 'client_secret': settings.OAUTH_CLIENT_SECRET, 'redirect_uri': settings.OAUTH_REDIRECT_URI}, timeout=8)
        result.raise_for_status()
        token = result.json()
        result = session.get(settings.OAUTH_BASE_URL + '/oauth/userinfo/', params={'entry_number': token['entry_number']}, headers={'Authorization': 'Bearer ' + token['access_token']}, timeout=8)
        result.raise_for_status()
        profile = result.json()
        # The replica has an unrelated-user fallback. Never accept such a response.
        if str(profile.get('entry_number', '')).strip().upper() != str(token['entry_number']).strip().upper():
            raise SignInError('Directory identity did not match the authenticated account.')
        if token.get('user_id') and profile.get('user_id') and token['user_id'].lower() != profile['user_id'].lower():
            raise SignInError('Directory identity did not match the authenticated account.')
        expected_id = str(profile.get('user_id') or token.get('user_id') or '').lower()
        if original_identifier.lower() not in (expected_id, str(profile.get('email', '')).lower()):
            raise SignInError('The returned profile did not match your sign-in identifier. Contact RSD.')
        return profile, str(token.get('user_id') or profile.get('user_id') or token['entry_number'])
