"""Local catalogue projection and idempotent first-availability arrival processing."""
import hashlib
import json
import re
from datetime import timedelta
from django.db import transaction
from django.db.models import Count, Q, Subquery
from django.utils import timezone
from apps.accounts.models import AcademicTerm, Personalization
from apps.discovery.models import KohaBook
from apps.discovery.koha_client import source_key
from apps.discovery.normalization import safe_url
from apps.library_api.models import Ebook, NewArrival
from apps.accounts.interest_search import normalize
from .mapping import Mapper
from .models import Resource, ResourceTopic, PipelineState, Arrival, Notification, AlertDelivery


def headings(value):
    if isinstance(value, list):
        return [str(item) for item in value if isinstance(item, str)]
    return [part.strip() for part in re.split(r'[;|\n]', str(value or '')) if part.strip()]


def work_key(title, author, isbn):
    from apps.discovery.koha_index import isbn_values
    for candidate in isbn_values(isbn or ''):
        digits = re.sub(r'[^0-9Xx]', '', candidate).upper()
        if len(digits) == 10:
            values = [10 if char == 'X' else int(char) for char in digits]
            if sum((10-index)*value for index,value in enumerate(values)) % 11:
                continue
            prefix = '978' + digits[:9]
            check = (10 - sum(int(char)*(1 if index % 2 == 0 else 3) for index,char in enumerate(prefix)) % 10) % 10
            return 'isbn:' + prefix + str(check)
        if len(digits) == 13 and digits.isdigit():
            check = (10 - sum(int(char)*(1 if index % 2 == 0 else 3) for index,char in enumerate(digits[:12])) % 10) % 10
            if check == int(digits[-1]):
                return 'isbn:' + digits
    return 'title:' + hashlib.sha256((normalize(title) + '|' + normalize(author)).encode()).hexdigest()


def projection(row, kind, source):
    if kind == 'koha':
        meta = row.metadata
        data = dict(title=row.title, author=row.author, subjects=headings(meta.get('subjects')),
                    description=str(meta.get('abstract') or meta.get('notes') or ''), isbn=str(meta.get('isbn') or '')[:100],
                    url=safe_url(meta.get('url')) or '', active=row.active)
        ready = False
    elif kind == 'ebook':
        data = dict(title=row.title, author=row.author, subjects=headings(row.subject), description='',
                    isbn=row.isbn[:100], url=safe_url(row.url) or '', active=row.is_active)
        ready = bool(data['url'])
    else:
        data = dict(title=row.title, author=row.author, subjects=headings(row.subject or row.category),
                    description=row.general_note, isbn=row.isbn[:100], url=safe_url(row.opac_url or row.opac_link) or '',
                    active=row.is_active and (not row.arrival_date or row.arrival_date <= timezone.localdate()))
        ready = bool(row.arrival_date and row.arrival_date <= timezone.localdate())
    data['active'] = data['active'] and bool(data['title'].strip())
    fingerprint = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
    return data, ready and data['active'], fingerprint


def project_source(queryset, kind, source, mapper, progress=None, batch_size=2000):
    state, _ = PipelineState.objects.get_or_create(source=source)
    initial = not state.baseline_completed
    cursor = state.cursor if initial else 0
    while True:
        rows = list(queryset.filter(pk__gt=cursor).order_by('pk')[:batch_size])
        if not rows:
            break
        identifiers = [f'{source}:{row.pk}' for row in rows]
        existing = Resource.objects.in_bulk(identifiers)
        changed, mappings = [], []
        for row, identifier in zip(rows, identifiers):
            data, ready, fingerprint = projection(row, kind, source)
            resource = existing.get(identifier)
            if resource and resource.fingerprint == fingerprint and resource.mapped_version == mapper.version:
                continue
            resource = resource or Resource(id=identifier, source=source, source_id=row.pk, kind=kind,
                work_key=work_key(data['title'], data['author'], data['isbn']), baseline=initial)
            for key, value in data.items():
                setattr(resource, key, value)
            resource.fingerprint = fingerprint
            if not data['active']:
                resource.state = 'retired'
            elif ready or resource.first_available_at:
                resource.state = 'available'
            else:
                resource.state = 'pending'
            if resource.state == 'available' and not resource.first_available_at:
                resource.first_available_at = timezone.now()
            resource.mapped_version = mapper.version
            changed.append(resource)
            for term_id, match in mapper.matches(resource.title, resource.subjects, resource.description).items():
                mappings.append(ResourceTopic(resource_id=resource.pk, term_id=term_id, ranked_at=resource.first_available_at or resource.first_seen_at or timezone.now(), strength=match[0], method=match[1], evidence=match[2], alert_eligible=match[3]))
        with transaction.atomic():
            if changed:
                Resource.objects.bulk_create(changed, update_conflicts=True, unique_fields=['id'], update_fields=[
                    'title', 'author', 'subjects', 'description', 'isbn', 'url', 'active', 'fingerprint', 'state',
                    'first_available_at', 'mapped_version', 'updated_at'], batch_size=1000)
                ResourceTopic.objects.filter(resource_id__in=[row.pk for row in changed]).delete()
                ResourceTopic.objects.bulk_create(mappings, batch_size=3000)
            cursor = rows[-1].pk
            state.cursor = cursor
            state.save(update_fields=['cursor', 'updated_at'])
        if progress:
            progress(kind, cursor, len(changed))
    Resource.objects.filter(source=source).exclude(source_id__in=Subquery(queryset.values('pk'))).update(active=False, state='retired')
    state.baseline_completed, state.cursor = True, 0
    state.save()


def refresh_coverage():
    counts = dict(ResourceTopic.objects.filter(resource__active=True, term__active=True).values('term_id').annotate(n=Count('resource__work_key', distinct=True)).values_list('term_id', 'n'))
    now = timezone.now()
    terms = list(AcademicTerm.objects.all())
    for term in terms:
        term.resource_count, term.coverage_updated_at = counts.get(term.pk, 0), now
    AcademicTerm.objects.bulk_update(terms, ['resource_count', 'coverage_updated_at'], batch_size=1000)


def confirm_pending(limit=30):
    from apps.discovery.koha_availability import book_availability
    from apps.discovery.availability import fresh_snapshot
    pending = Resource.objects.filter(kind='koha', active=True, baseline=False, state='pending').filter(
        Q(readiness_checked_at__isnull=True) | Q(readiness_checked_at__lt=timezone.now() - timedelta(minutes=5))).order_by('readiness_checked_at', 'id')[:limit]
    for resource in pending:
        Resource.objects.filter(pk=resource.pk).update(readiness_checked_at=timezone.now())
        try:
            snapshot = book_availability(resource.source_id)
        except KohaBook.DoesNotExist:
            continue
        usable = any(item.get('label') in ('Available in library', 'On loan', 'In-library use') for item in snapshot.get('items', []))
        if fresh_snapshot(snapshot) and not snapshot.get('stale') and not snapshot.get('truncated') and usable:
            Resource.objects.filter(pk=resource.pk, state='pending').update(state='available', first_available_at=timezone.now())


@transaction.atomic
def create_arrival(resource):
    # A lock serializes multiple resources for the same logical title/work.
    resource = Resource.objects.select_for_update().get(pk=resource.pk)
    if resource.arrival_processed or resource.state != 'available' or not resource.active:
        return
    duplicate = Resource.objects.filter(work_key=resource.work_key, first_available_at__isnull=False).exclude(pk=resource.pk).filter(
        Q(baseline=True) | Q(arrival_processed=True)).exists()
    if not resource.baseline and not duplicate:
        Arrival.objects.get_or_create(work_key=resource.work_key, defaults={'resource': resource})
    resource.arrival_processed = True
    resource.save(update_fields=['arrival_processed'])


def deliver_alerts():
    # Only recent arrivals, strong explicit matches, and users already opted in at arrival time.
    arrivals = Arrival.objects.filter(created_at__gte=timezone.now() - timedelta(days=1), resource__active=True).select_related('resource')
    for arrival in arrivals:
        from .visibility import live_resources
        if not live_resources().filter(pk=arrival.resource_id).exists():
            continue
        term_ids = ResourceTopic.objects.filter(resource=arrival.resource, alert_eligible=True, term__active=True).values('term_id')
        profiles = Personalization.objects.filter(alerts_enabled=True, updated_at__lte=arrival.created_at,
            identity__user__is_active=True, interests__in=Subquery(term_ids)).distinct()
        for profile in profiles:
            selected = list(profile.interests.filter(active=True))
            narrow_parents = {term.parent_id for term in selected if term.kind != 'subject'}
            effective = {term.pk for term in selected if term.pk not in narrow_parents}
            if not ResourceTopic.objects.filter(resource=arrival.resource, term_id__in=effective, alert_eligible=True).exists():
                continue
            from .recommendations import suppressed_work_keys
            if arrival.work_key in suppressed_work_keys(profile.identity):
                continue
            with transaction.atomic():
                locked = Personalization.objects.select_for_update().filter(pk=profile.pk, alerts_enabled=True, updated_at__lte=arrival.created_at).first()
                if not locked:
                    continue
                _, created = AlertDelivery.objects.get_or_create(identity=profile.identity, arrival=arrival)
                if not created:
                    continue
                # Hourly buckets coalesce bulk acquisitions into one inbox item.
                bucket = arrival.created_at.strftime('%Y%m%d%H')
                note, _ = Notification.objects.get_or_create(identity=profile.identity, bucket=bucket)
                note.arrivals.add(arrival)
                note.read_at = None
                note.save(update_fields=['read_at', 'updated_at'])


def run_pipeline(progress=None, check_copies=True):
    mapper = Mapper()
    current = 'koha:' + source_key()
    Resource.objects.filter(kind='koha').exclude(source=current).update(active=False, state='retired')
    project_source(KohaBook.objects.filter(source=source_key()), 'koha', current, mapper, progress)
    project_source(Ebook.objects.all(), 'ebook', 'ebook', mapper, progress)
    project_source(NewArrival.objects.all(), 'arrival', 'arrival', mapper, progress)
    refresh_coverage()
    if check_copies:
        confirm_pending()
    Resource.objects.filter(state='available', baseline=True, arrival_processed=False).update(arrival_processed=True)
    for resource in Resource.objects.filter(state='available', baseline=False, arrival_processed=False).iterator(chunk_size=1000):
        create_arrival(resource)
    deliver_alerts()
