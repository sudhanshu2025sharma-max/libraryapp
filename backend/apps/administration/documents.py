import io
import zipfile
from pathlib import Path
from django.conf import settings
from django.http import HttpResponse, Http404
from django.shortcuts import render, get_object_or_404
from django.core.paginator import Paginator
from minio.error import S3Error
from urllib3.exceptions import HTTPError
from apps.accounts.models import Identity
from apps.media_store.storage import read
from .auth import staff_required


@staff_required
def documents(request):
    query = request.GET.get('q', '').strip().upper()[:80]
    identities = Identity.objects.prefetch_related('files').order_by('entry_number')
    identities = identities.filter(entry_number__icontains=query) if query else identities.none()
    page = Paginator(identities, 20).get_page(request.GET.get('page'))
    for identity in page:
        attach_documents(identity)
    return render(request, 'admin/accounts_membership/documents.html', {'section': 'documents', 'query': query, 'page': page})


@staff_required
def bundle(request, identity_id):
    identity = get_object_or_404(Identity, pk=identity_id)
    output = io.BytesIO()
    try:
        with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
            for file in identity.files.all():
                extension = 'pdf' if file.kind == 'membership_form' else 'jpg'
                archive.writestr(f'{identity.entry_number}/{file.kind}.{extension}', read(file))
    except (S3Error, HTTPError):
        return HttpResponse('Storage is temporarily unavailable. Please retry.', status=503)
    if not identity.files.exists():
        raise Http404('No documents uploaded yet.')
    response = HttpResponse(output.getvalue(), content_type='application/zip')
    response['Content-Disposition'] = f'attachment; filename="{identity.entry_number}-documents.zip"'
    response['Cache-Control'] = 'private, no-store'
    return response


def asset(request, section, filename):
    # Only declared CSS and JS can be served. HTML templates are never exposed.
    allowed = {'shared': {'admin.css', 'admin.js'}, 'accounts_membership': {'membership.css', 'membership.js'}}
    if filename not in allowed.get(section, set()):
        raise Http404()
    path = settings.BASE_DIR / 'templates' / 'admin' / section / filename
    return HttpResponse(path.read_text(), content_type='text/css' if filename.endswith('.css') else 'text/javascript')


def attach_documents(identity):
    files = {file.kind: file for file in identity.files.all()}
    identity.document_slots = [{'kind': kind, 'label': label, 'file': files.get(kind)} for kind, label in [('photo', 'Photo'), ('signature', 'Signature'), ('membership_form', 'Application PDF')]]
