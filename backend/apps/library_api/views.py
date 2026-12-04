from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from .koha import KohaError, configured, get_libraries

User = get_user_model()


@api_view(['GET'])
def health(request):
    from django.db import connection
    with connection.cursor() as cursor:
        cursor.execute('SELECT 1')
        cursor.fetchone()
    return Response({'status': 'ok', 'database': connection.vendor, 'koha_configured': configured()})


@api_view(['GET'])
def koha_status(request):
    return Response({'configured': configured(), 'message': 'Ready to connect' if configured() else 'Add KOHA_BASE_URL to the project .env to connect the demo Koha instance.'})


@api_view(['GET'])
def koha_libraries(request):
    if not configured():
        return Response({'detail': 'Koha server URL is not configured.'}, status=503)
    try:
        return Response(get_libraries())
    except KohaError as exc:
        return Response({'detail': str(exc)}, status=502)

