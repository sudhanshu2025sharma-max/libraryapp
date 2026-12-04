from django.utils import timezone
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed
from .models import DeviceSession
from .services import digest


class InstitutionalSession(BaseAuthentication):
    def authenticate(self, request):
        header = request.headers.get('Authorization', '')
        if not header.startswith('Token '):
            return None
        session = DeviceSession.objects.select_related('identity__user').filter(digest=digest(header[6:]), expires_at__gt=timezone.now(), identity__user__is_active=True).first()
        if not session:
            raise AuthenticationFailed('Session expired. Please sign in through IIT Delhi.')
        return session.identity.user, session
