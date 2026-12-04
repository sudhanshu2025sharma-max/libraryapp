from django.db import transaction
from django.db.models import Subquery
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from apps.accounts.models import Personalization
from apps.accounts.interests import term_data
from .models import Resource, ResourceTopic, PipelineState, Feedback, Notification, Arrival
from .visibility import live_resources
from .recommendations import suppressed_work_keys
from .recommendations import recommendations, resource_data


def feedback_for(identity, resource):
    return Feedback.objects.filter(identity=identity, resource__work_key=resource.work_key).order_by('-updated_at').first()


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def feed(request):
    view = request.query_params.get('view', 'recommended')
    if view not in ('recommended', 'saved'):
        return Response({'detail': 'Choose recommended or saved resources.'}, status=400)
    profile = Personalization.objects.filter(identity=request.user.identity).first()
    try:
        offset = int(request.query_params.get('offset', 0))
        if offset < 0 or offset > 10000:
            raise ValueError
    except ValueError:
        return Response({'detail': 'Invalid saved-resource page.'}, status=400)
    rows = recommendations(request.user.identity, saved=view == 'saved', limit=offset + 31 if view == 'saved' else 12)
    return Response({'results': rows[offset:offset + 30] if view == 'saved' else rows,
        'next_offset': offset + 30 if view == 'saved' and len(rows) > offset + 30 else None,
        'has_interests': bool(profile and profile.interests.exists()),
        'indexing': not PipelineState.objects.filter(baseline_completed=True).exists(),
        'unread_count': visible_notes(request.user.identity).filter(read_at__isnull=True).count()})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def resource_detail(request, identifier):
    resource = get_object_or_404(live_resources(), pk=identifier)
    links = ResourceTopic.objects.filter(resource=resource, term__active=True).select_related('term').order_by('-strength', 'term_id')[:8]
    return Response({**resource_data(resource, feedback=feedback_for(request.user.identity, resource)),
                     'topics': [term_data(link.term) for link in links]})


class FeedbackInput(serializers.Serializer):
    saved = serializers.BooleanField(required=False)
    preference = serializers.ChoiceField(choices=['neutral', 'more', 'irrelevant', 'hidden'], required=False)


@api_view(['PUT'])
@permission_classes([IsAuthenticated])
@transaction.atomic
def feedback(request, identifier):
    resource = get_object_or_404(live_resources(), pk=identifier)
    form = FeedbackInput(data=request.data)
    if not form.is_valid() or not form.validated_data:
        return Response({'detail': 'Choose Save, More like this, Not relevant, Hide, or Undo.'}, status=400)
    # Serialize concurrent Save / preference updates for this user.
    from apps.accounts.models import Identity
    Identity.objects.select_for_update().get(pk=request.user.identity.pk)
    previous = feedback_for(request.user.identity, resource)
    row, _ = Feedback.objects.get_or_create(identity=request.user.identity, resource=resource,
        defaults={'saved': previous.saved if previous else False, 'preference': previous.preference if previous else 'neutral'})
    Feedback.objects.filter(identity=request.user.identity, resource__work_key=resource.work_key).update(**form.validated_data, updated_at=timezone.now())
    row.refresh_from_db()
    return Response(resource_data(resource, feedback=row))


def visible_arrivals(identity):
    return Arrival.objects.filter(resource_id__in=Subquery(live_resources().values('pk'))).exclude(resource__work_key__in=suppressed_work_keys(identity))


def visible_notes(identity):
    return Notification.objects.filter(identity=identity, arrivals__in=Subquery(visible_arrivals(identity).values('pk'))).distinct()


def notification_data(note, identity):
    active = note.arrivals.filter(pk__in=Subquery(visible_arrivals(identity).values('pk'))).select_related('resource').order_by('-created_at', '-pk')
    first = list(active[:3])
    return {'id': note.pk, 'count': active.count(), 'read': note.read_at is not None,
        'created_at': note.created_at, 'updated_at': note.updated_at,
        'titles': [arrival.resource.title for arrival in first]}


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def notifications(request):
    rows = visible_notes(request.user.identity)[:30]
    return Response({'results': [notification_data(note, request.user.identity) for note in rows],
        'unread_count': visible_notes(request.user.identity).filter(read_at__isnull=True).count()})


@api_view(['GET', 'PATCH'])
@permission_classes([IsAuthenticated])
def notification_detail(request, pk):
    note = get_object_or_404(Notification, pk=pk, identity=request.user.identity)
    if request.method == 'PATCH':
        note.read_at = timezone.now()
        note.save(update_fields=['read_at'])
        return Response({'read': True})
    try:
        offset = max(0, int(request.query_params.get('offset', 0)))
    except ValueError:
        return Response({'detail': 'Invalid page.'}, status=400)
    rows = list(note.arrivals.filter(pk__in=Subquery(visible_arrivals(request.user.identity).values('pk'))).select_related('resource').order_by('-created_at', '-pk')[offset:offset + 21])
    return Response({'results': [resource_data(row.resource, 'New in your interests', feedback=feedback_for(request.user.identity, row.resource)) for row in rows[:20]],
        'next_offset': offset + 20 if len(rows) > 20 else None})
