import hashlib
import secrets
from datetime import timedelta
from django.db import transaction
from django.utils import timezone
from .models import DeviceSession


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


@transaction.atomic
def new_session(identity):
    from rest_framework.exceptions import PermissionDenied
    if not identity.user_id or not identity.user.is_active:
        raise PermissionDenied('This app account has been removed. Contact RSD.')
    # Serialize concurrent logins for the three-device limit.
    type(identity).objects.select_for_update().get(pk=identity.pk)
    sessions = DeviceSession.objects.filter(identity=identity).order_by('-created_at')
    for old in sessions[2:]:
        old.delete()
    token = secrets.token_urlsafe(48)
    DeviceSession.objects.create(identity=identity, digest=digest(token), expires_at=timezone.now() + timedelta(hours=24))
    return token


def user_data(identity):
    from .interests import personalization_data
    reg = getattr(identity, 'registration', None)
    active = bool(identity.patron_id and identity.valid_till and identity.valid_till >= timezone.localdate() and not identity.koha_data.get('restricted') and not identity.koha_data.get('patron_card_lost'))
    status = 'active' if active else ('expired' if identity.valid_till else ('validity_unconfirmed' if identity.patron_id and not identity.valid_till else (reg.status if reg else 'registration_required')))
    return {'personalization': personalization_data(identity), 'id': identity.user_id, 'name': identity.directory.get('full_name', ''), 'email': identity.directory.get('email', ''), 'directory': identity.directory, 'membership_status': status, 'valid_till': identity.valid_till, 'borrowing_allowed': active, 'comment': reg.comment if reg else '', 'registration': reg.details if reg else None, 'files': list(identity.files.values_list('kind', flat=True)), 'profile': {**{key: reg.details.get(key, '') for key in ('mobile_number', 'personal_email', 'hostel_address', 'address', 'date_of_birth', 'gender') if reg}, **identity.profile}, 'photo_version': str(identity.files.filter(kind='photo').values_list('updated_at', flat=True).first() or ''), 'koha_status': 'verified' if identity.koha_checked_at else 'unavailable'}
