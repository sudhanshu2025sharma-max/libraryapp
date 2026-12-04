import secrets
from datetime import timedelta
from urllib.parse import urlencode
import requests
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from .models import OAuthAttempt, Identity, Registration, CourseMapping
from .services import digest, new_session, user_data


@api_view(['POST'])
def start(request):
    if not all((settings.OAUTH_BASE_URL, settings.OAUTH_CLIENT_ID, settings.OAUTH_CLIENT_SECRET, settings.OAUTH_REDIRECT_URI)):
        return Response({'detail': 'Institutional sign-in is not configured.'}, status=503)
    state, poll = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
    OAuthAttempt.objects.create(state_digest=digest(state), poll_digest=digest(poll), expires_at=timezone.now() + timedelta(minutes=5))
    url = settings.OAUTH_BASE_URL + '/oauth/authorize/?' + urlencode({'client_id': settings.OAUTH_CLIENT_ID, 'redirect_uri': settings.OAUTH_REDIRECT_URI, 'response_type': 'code', 'state': state})
    return Response({'authorization_url': url, 'poll_token': poll})


@api_view(['GET'])
@transaction.atomic
def callback(request):
    attempt = OAuthAttempt.objects.select_for_update().filter(state_digest=digest(request.query_params.get('state', '')), used=False, expires_at__gt=timezone.now()).first()
    if not attempt:
        return HttpResponse('Sign-in expired or invalid. Return to the library app and try again.', status=400)
    attempt.used = True
    try:
        if not request.query_params.get('code'):
            raise ValueError('Missing code')
        result = requests.post(settings.OAUTH_BASE_URL + '/oauth/token/', data={'grant_type': 'authorization_code', 'code': request.query_params['code'], 'client_id': settings.OAUTH_CLIENT_ID, 'client_secret': settings.OAUTH_CLIENT_SECRET, 'redirect_uri': settings.OAUTH_REDIRECT_URI}, timeout=10)
        result.raise_for_status()
        token = result.json()
        subject = str(token['entry_number'])
        response = requests.get(settings.OAUTH_BASE_URL + '/oauth/userinfo/', params={'entry_number': subject}, headers={'Authorization': 'Bearer ' + token['access_token']}, timeout=10)
        response.raise_for_status()
        profile = response.json()
        entry = str(profile.get('entry_number') or profile.get('employee_number') or '').strip().upper()
        if not entry or not profile.get('email') or not profile.get('full_name'):
            raise ValueError('Incomplete directory identity')
        identity = Identity.objects.filter(subject=subject).first()
        if not identity:
            user = get_user_model().objects.create_user(username='iitd:' + subject)
            identity = Identity(user=user, subject=subject, entry_number=entry)
        identity.directory = {k: str(profile.get(k, '')) for k in ('full_name', 'email', 'department', 'course', 'programme', 'category', 'phone')}
        identity.directory['course'] = identity.directory.get('course') or identity.directory.get('programme', '')
        identity.directory.update(entry_number=entry, user_id=subject)
        identity.save()
        attempt.identity = identity
    except (requests.RequestException, ValueError, KeyError):
        attempt.error = True
    attempt.save()
    return HttpResponse('Sign-in complete. Return to the library app.' if not attempt.error else 'Unable to verify your directory account. Return to the library app and try again.')


@api_view(['POST'])
@transaction.atomic
def poll(request):
    attempt = OAuthAttempt.objects.select_for_update().filter(poll_digest=digest(str(request.data.get('poll_token', ''))), expires_at__gt=timezone.now()).first()
    if not attempt or attempt.error:
        return Response({'detail': 'Sign-in failed or expired. Please try again.'}, status=400)
    if not attempt.identity_id:
        return Response({'pending': True})
    identity = attempt.identity
    attempt.delete()
    return Response({'token': new_session(identity), 'user': user_data(identity)})


@api_view(['GET', 'PATCH'])
@permission_classes([IsAuthenticated])
def me(request):
    identity = request.user.identity
    if request.method == 'PATCH':
        from .profile import ProfileForm
        form = ProfileForm(request.data)
        if set(request.data) - set(form.fields):
            return Response({'detail': 'Institutional identity and membership fields cannot be changed here.'}, status=400)
        if not form.is_valid():
            return Response({'detail': ' '.join(f'{key.replace("_", " ")}: {error}' for key, errors in form.errors.items() for error in errors)}, status=400)
        for key in request.data:
            value = form.cleaned_data[key]
            identity.profile[key] = value.isoformat() if hasattr(value, 'isoformat') else value
        identity.save(update_fields=['profile'])
    return Response({'user': user_data(identity)})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def register(request):
    identity = request.user.identity
    Identity.objects.select_for_update().get(pk=identity.pk)
    existing = getattr(identity, 'registration', None)
    if existing and existing.status != 'correction':
        return Response({'detail': 'A registration already exists.'}, status=409)
    if request.data.get('confirmed') is not True:
        return Response({'detail': 'Please confirm that your information is valid and authentic.'}, status=400)
    details = {k: str(request.data.get(k, '')).strip() for k in ('full_name', 'email', 'department', 'course', 'entry_number', 'user_id')}
    if any(not value or len(value) > 200 for value in details.values()) or '@' not in details['email']:
        return Response({'detail': 'Complete all fields with valid details.'}, status=400)
    from .validation import validate_additional
    from apps.media_store.forms import generate
    from minio.error import S3Error
    from urllib3.exceptions import HTTPError
    try:
        details.update(validate_additional(request.data))
    except ValueError as exc:
        return Response({'detail': str(exc)}, status=400)
    if identity.files.filter(kind__in=['photo', 'signature']).count() != 2:
        return Response({'detail': 'Upload your photo and signature before submitting.'}, status=400)
    details['entry_number'] = details['entry_number'].upper()
    from .course_mapping import category_for
    category = category_for(identity.directory.get('course') or identity.directory.get('programme', ''))
    changed = any(details.get(k) != identity.directory.get(k) for k in ('full_name', 'email', 'department', 'course', 'entry_number', 'user_id'))
    registration, _ = Registration.objects.update_or_create(identity=identity, defaults={'details': details, 'status': 'pending', 'category': category, 'manual_review': changed or not bool(category)})
    try:
        generate(registration)
    except (S3Error, HTTPError):
        transaction.set_rollback(True)
        return Response({'detail': 'Unable to save your application PDF. Please retry.'}, status=503)
    return Response({'user': user_data(identity)}, status=201)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def logout(request):
    request.auth.delete()
    return Response({'detail': 'Signed out.'})


@api_view(['POST'])
@transaction.atomic
def login(request):
    from .institution import authenticate, SignInError
    from .membership import resolve, KohaUnavailable
    identifier = str(request.data.get('identifier', '')).strip()
    password = request.data.get('password', '')
    if not identifier or not isinstance(password, str) or not password or len(identifier) > 150 or len(password) > 1024:
        return Response({'detail': 'Enter your User ID or Email and Kerberos password.'}, status=400)
    try:
        profile, subject = authenticate(identifier, password)
        entry = str(profile.get('entry_number', '')).strip().upper()
        if not entry or not profile.get('email') or not profile.get('full_name'):
            return Response({'detail': 'Your institutional profile is incomplete. Contact RSD.'}, status=502)
        identity = Identity.objects.filter(entry_number=entry).first()
        if not identity:
            user = get_user_model().objects.create_user(username='iitd:' + subject)
            identity = Identity(user=user, subject=subject, entry_number=entry)
        if not identity.user_id:
            # An archived document owner is not a disabled app account.
            # A new institutional sign-in starts a fresh app account.
            identity.user = get_user_model().objects.create_user(username='iitd:' + subject)
            identity.profile = {}
            from .models import Personalization, MissingTopicRequest
            from apps.sdi.models import Feedback, Notification, AlertDelivery
            Feedback.objects.filter(identity=identity).delete()
            Notification.objects.filter(identity=identity).delete()
            AlertDelivery.objects.filter(identity=identity).delete()
            Personalization.objects.filter(identity=identity).delete()
            MissingTopicRequest.objects.filter(identity=identity).delete()
            Registration.objects.filter(identity=identity).delete()
            identity.patron_id = ''
            identity.valid_till = None
            identity.koha_data = {}
            identity.koha_checked_at = None
        elif not identity.user.is_active:
            return Response({'detail': 'Access to this account is restricted. Please contact the library.'}, status=403)
        identity.directory = {key: str(profile.get(key) or '') for key in ('full_name', 'email', 'department', 'course', 'programme', 'category', 'phone')}
        identity.directory['course'] = identity.directory.get('course') or identity.directory.get('programme', '')
        identity.directory.update(entry_number=entry, user_id=subject)
        identity.save()
        try:
            resolve(identity)
        except KohaUnavailable:
            if not identity.patron_id and not getattr(identity, 'registration', None):
                return Response(
                    {'detail': 'We could not verify your library membership. Please try again shortly or continue as a guest.'},
                    status=503,
                )
        return Response({'token': new_session(identity), 'user': user_data(identity)})
    except SignInError as exc:
        return Response({'detail': str(exc)}, status=401)
    except (requests.RequestException, ValueError, KeyError):
        return Response({'detail': 'Institutional authentication is unavailable. Please try again.'}, status=503)
