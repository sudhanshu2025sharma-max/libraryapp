from django import forms
from django.contrib import messages
from django.db import transaction
from django.shortcuts import get_object_or_404, render, redirect
from django.views.decorators.http import require_http_methods
from apps.accounts.models import Identity, AccountRemoval, Registration
from apps.accounts.membership import lookup, koha_request, KohaUnavailable
from apps.media_store.storage import client
from minio.error import S3Error
from urllib3.exceptions import HTTPError
from .auth import staff_required


class RemovalForm(forms.Form):
    remove_app = forms.BooleanField(required=False)
    remove_koha = forms.BooleanField(required=False)
    remove_documents = forms.BooleanField(required=False)
    confirm_entry = forms.CharField(max_length=80)


@staff_required
@require_http_methods(['GET', 'POST'])
def remove_account(request, identity_id):
    identity = get_object_or_404(Identity, pk=identity_id)
    form = RemovalForm(request.POST if request.method == 'POST' else None, initial={'remove_app': True})
    if request.method == 'POST' and form.is_valid():
        data = form.cleaned_data
        if data['confirm_entry'].strip().upper() != identity.entry_number.upper():
            form.add_error('confirm_entry', 'The entry number does not match.')
        elif not any(data[key] for key in ('remove_app', 'remove_koha', 'remove_documents')):
            form.add_error(None, 'Choose at least one action.')
        elif identity.user_id == request.user.pk or (identity.user_id and identity.user.is_staff):
            form.add_error(None, 'Staff accounts cannot be removed through the patron workflow.')
        else:
            audit = AccountRemoval.objects.create(entry_number=identity.entry_number, actor=request.user, **{key: data[key] for key in ('remove_app','remove_koha','remove_documents')})
            # External operations are recorded first; failures retain the app identity.
            try:
                if data['remove_koha']:
                    patron = lookup(identity)
                    if patron:
                        if str(patron.get('cardnumber','')).upper() != identity.entry_number.upper():
                            raise KohaUnavailable('Koha returned a different card number. No account was deleted.')
                        koha_request('DELETE', f"patrons/{patron['patron_id']}")
                    audit.completed.append('koha')
                    audit.save(update_fields=['completed'])
                    identity.patron_id = ''
                    identity.valid_till = None
                    identity.koha_data = {}
                    identity.save(update_fields=['patron_id','valid_till','koha_data'])
                    reg = getattr(identity, 'registration', None)
                    if reg:
                        from apps.accounts.models import SyncJob
                        SyncJob.objects.filter(registration=reg).delete()
                        reg.status = 'rejected'
                        reg.comment = 'Koha membership removed by staff.'
                        reg.save(update_fields=['status','comment'])
                if data['remove_documents']:
                    for file in identity.files.all():
                        client().remove_object(file.bucket, file.object_key)
                        audit.completed.append('document:' + file.kind)
                        audit.save(update_fields=['completed'])
                        file.delete()
                    audit.completed.append('documents')
                    audit.save(update_fields=['completed'])
                if data['remove_app']:
                    # Retain the identity as an archive so retained documents remain searchable.
                    with transaction.atomic():
                        identity.devicesession_set.all().delete()
                        identity.oauthattempt_set.all().delete()
                        reg = getattr(identity, 'registration', None)
                        if reg:
                            from apps.accounts.models import SyncJob
                            SyncJob.objects.filter(registration=reg).delete()
                        if identity.user_id:
                            identity.user.delete()
                            identity.user = None
                        Registration.objects.filter(identity=identity).delete()
                        from apps.accounts.models import Personalization, MissingTopicRequest
                        from apps.sdi.models import Feedback, Notification, AlertDelivery
                        Feedback.objects.filter(identity=identity).delete()
                        Notification.objects.filter(identity=identity).delete()
                        AlertDelivery.objects.filter(identity=identity).delete()
                        Personalization.objects.filter(identity=identity).delete()
                        MissingTopicRequest.objects.filter(identity=identity).delete()
                        identity.profile = {}
                        identity.save(update_fields=['profile', 'user'])
                    audit.completed.append('app')
                    audit.save(update_fields=['completed'])
                audit.status = 'complete'
                audit.save(update_fields=['status'])
                messages.success(request, 'Selected account removal actions completed.')
                return redirect('/admin/patrons/')
            except (KohaUnavailable, S3Error, HTTPError) as exc:
                audit.status = 'failed'
                audit.error = str(exc)
                audit.save(update_fields=['status','error'])
                form.add_error(None, 'An external operation failed. App access was preserved. Completed external actions are recorded; review before retrying.')
    return render(request, 'admin/accounts_membership/remove.html', {'identity': identity, 'form': form, 'section': 'patrons', 'history': AccountRemoval.objects.filter(entry_number=identity.entry_number).select_related('actor').order_by('-created_at')[:5]})


@staff_required
def patrons(request):
    from django.core.paginator import Paginator
    query = request.GET.get('q','').strip()[:80]
    identities = Identity.objects.select_related('user').order_by('entry_number')
    if query:
        identities = identities.filter(entry_number__icontains=query)
    return render(request, 'admin/accounts_membership/patrons.html', {'page': Paginator(identities, 25).get_page(request.GET.get('page')), 'query': query, 'section':'patrons'})
