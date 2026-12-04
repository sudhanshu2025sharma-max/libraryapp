from .auth import staff_required
from django.contrib import messages
from django.shortcuts import render, redirect, get_object_or_404
from django.db import transaction
from django.utils import timezone
from apps.accounts.models import Registration, SyncJob, CourseMapping, Identity, PatronCategory


@staff_required
def dashboard(request, registration_id=None):
    if request.method == 'POST':
        if request.POST.get('action') == 'bulk_approve':
            return bulk_approve(request)
        registration = get_object_or_404(Registration, pk=request.POST.get('registration_id'))
        action = request.POST.get('action')
        with transaction.atomic():
            registration = Registration.objects.select_for_update().get(pk=registration.pk)
            if action == 'refresh':
                from apps.accounts.membership import lookup, persist, KohaUnavailable
                try:
                    patron = lookup(registration.identity)
                    if patron:
                        persist(registration.identity, patron)
                        messages.success(request, 'Local membership cache refreshed from Koha.')
                    else:
                        messages.error(request, 'No Koha patron matches this verified entry number.')
                except KohaUnavailable:
                    messages.error(request, 'Koha is unavailable. The existing cached record was preserved.')
                return redirect('/admin/')
            if registration.status == 'active':
                messages.error(request, 'This membership is already active.')
                return redirect('/admin/')
            registration.comment = request.POST.get('comment', '').strip()[:3000]
            if action == 'approve':
                category = request.POST.get('category', '').strip()
                if not category or not PatronCategory.objects.filter(code=category).exists():
                    messages.error(request, 'Select a reviewed Koha category before approving.')
                    return redirect('/admin/')
                registration.category = category
                registration.status = 'approved_sync_pending'
                registration.save()
                SyncJob.objects.update_or_create(registration=registration, defaults={'attempts': 0, 'next_attempt': timezone.now(), 'dead_letter': False, 'last_error': ''})
                messages.success(request, 'Approved. Koha synchronization is queued.')
            elif action in ('correction', 'rejected'):
                if not registration.comment:
                    messages.error(request, 'Add a comment explaining the correction or rejection.')
                    return redirect('/admin/')
                registration.status = action
                registration.save()
                SyncJob.objects.filter(registration=registration).delete()
                messages.success(request, 'Review decision saved.')
        return redirect('/admin/')
    query = request.GET.get('q', '').strip().upper()[:80]
    selected = request.GET.get('status', 'all' if query else 'pending')
    registrations = Registration.objects.filter(identity__user__is_active=True).select_related('identity', 'syncjob').prefetch_related('identity__files').order_by('created_at')
    if registration_id:
        registrations = registrations.filter(pk=registration_id)
        selected = 'all'
    if selected != 'all':
        registrations = registrations.filter(status=selected)
    if query:
        registrations = registrations.filter(identity__entry_number__icontains=query)
    from django.core.paginator import Paginator
    per_page = int(request.GET.get('per_page', '20')) if request.GET.get('per_page', '20') in ('20','50','100') else 20
    page = Paginator(registrations, per_page).get_page(request.GET.get('page'))
    from .documents import attach_documents
    from apps.accounts.course_mapping import refresh_registration
    for registration in page:
        if registration.status == 'pending':
            refresh_registration(registration)
        attach_documents(registration.identity)
    return render(request, 'admin/accounts_membership/index.html', {'registrations': page, 'page': page, 'detail': bool(registration_id), 'per_page': per_page, 'query': query, 'section': 'memberships', 'selected': selected, 'pending_count': Registration.objects.filter(status='pending', identity__user__is_active=True).count(), 'dead_letter_count': SyncJob.objects.filter(dead_letter=True).count(), 'sync_count': Registration.objects.filter(status='approved_sync_pending', identity__user__is_active=True).count(), 'active_count': Identity.objects.filter(valid_till__gte=timezone.localdate()).exclude(patron_id='').count(), 'categories': PatronCategory.objects.all()})


@staff_required
def bulk_approve(request):
    from django.http import HttpResponseNotAllowed
    from apps.accounts.course_mapping import refresh_registration
    if request.method != 'POST':
        return HttpResponseNotAllowed(['POST'])
    values = request.POST.getlist('registration_ids')
    if not values or len(values) > 100 or any(not value.isdigit() for value in values):
        messages.error(request, 'Select between 1 and 100 applications to approve.')
        return redirect('/admin/')
    approved = skipped = 0
    with transaction.atomic():
        rows = Registration.objects.select_for_update().filter(pk__in=set(values)).order_by('pk')
        for reg in rows:
            if reg.status != 'pending' or not reg.identity.user_id or not reg.identity.user.is_active:
                skipped += 1
                continue
            # Revalidate mappings and directory edits server-side, not from checkboxes.
            if not refresh_registration(reg) or reg.identity.files.filter(kind__in=['photo','signature','membership_form']).count() != 3:
                skipped += 1
                continue
            reg.status = 'approved_sync_pending'
            reg.save(update_fields=['status','updated_at'])
            SyncJob.objects.get_or_create(registration=reg, defaults={'next_attempt':timezone.now()})
            approved += 1
    messages.success(request, f'{approved} application(s) approved and queued. {skipped} skipped for individual review or changed status.')
    return redirect('/admin/')
