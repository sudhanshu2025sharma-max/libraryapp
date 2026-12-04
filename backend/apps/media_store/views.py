import io
from PIL import Image, ImageOps, UnidentifiedImageError
from minio.error import S3Error
from urllib3.exceptions import HTTPError
from django.http import HttpResponse
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from .models import PatronFile
from .storage import save, read


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def upload(request, kind):
    if kind not in ('photo', 'signature'):
        return Response({'detail': 'Unsupported upload type.'}, status=400)
    reg = getattr(request.user.identity, 'registration', None)
    if kind == 'signature' and reg and reg.status != 'correction':
        return Response({'detail': 'Uploads are locked after review.'}, status=409)
    file = request.FILES.get('file')
    if not file or file.size > 5 * 1024 * 1024:
        return Response({'detail': 'Choose a JPEG or PNG image smaller than 5 MB.'}, status=400)
    try:
        image = Image.open(file)
        if image.format not in ('JPEG', 'PNG') or image.width * image.height > 16000000:
            raise ValueError()
        image.load()
        image = ImageOps.exif_transpose(image)
        image.thumbnail((1800, 1800))
        if image.mode in ('RGBA', 'LA') or 'transparency' in image.info:
            rgba = image.convert('RGBA')
            image = Image.new('RGB', rgba.size, 'white')
            image.paste(rgba, mask=rgba.getchannel('A'))
        output = io.BytesIO()
        image.convert('RGB').save(output, 'JPEG', quality=90)
        # Re-encoding removes embedded metadata and rejects disguised files.
        stored = save(request.user.identity, kind, output.getvalue(), 'image/jpeg', 'jpg')
    except (UnidentifiedImageError, ValueError, OSError, Image.DecompressionBombError):
        return Response({'detail': 'The file must be a valid JPEG or PNG image.'}, status=400)
    except (S3Error, HTTPError):
        return Response({'detail': 'File storage is unavailable. Please retry.'}, status=503)
    return Response({'kind': stored.kind, 'uploaded': True})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def download(request, kind):
    if request.user.is_staff:
        from apps.accounts.models import DashboardAccess
        subject = request.session.get('kerberos_admin_subject', '')
        if not DashboardAccess.objects.filter(subject=subject, enabled=True).exists():
            return Response({'detail': 'Please sign in to the dashboard again.'}, status=403)
    identity_id = request.query_params.get('identity') if request.user.is_staff else request.user.identity.pk
    if request.user.is_staff and not identity_id:
        return Response({'detail': 'Select a patron.'}, status=400)
    file = PatronFile.objects.filter(identity_id=identity_id, kind=kind).first()
    if not file:
        return Response({'detail': 'File not found.'}, status=404)
    try:
        response = HttpResponse(read(file), content_type=file.content_type)
    except (S3Error, HTTPError):
        return Response({'detail': 'File storage unavailable.'}, status=503)
    response['Content-Disposition'] = f'inline; filename="{kind}.{ "pdf" if kind == "membership_form" else "jpg"}"'
    response['Cache-Control'] = 'private, no-store'
    response['X-Content-Type-Options'] = 'nosniff'
    return response
