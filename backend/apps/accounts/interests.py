"""Controlled interests. Free-text suggestions never enter matching data."""
from django.db import transaction
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from .models import AcademicTerm, Identity, Personalization, MissingTopicRequest
from .interest_search import display_label, search_match, area_suggestions, normalize


def term_data(term):
    return {'id': term.pk, 'label': term.label, 'kind': term.kind,
            'subject_id': term.parent_id, 'description': term.summary or term.description,
            'keywords': term.keywords, 'display_label': display_label(term), 'resource_count': term.resource_count,
            'coverage_updated_at': term.coverage_updated_at}


def personalization_data(identity):
    preferences = Personalization.objects.filter(identity=identity).first()
    terms = list(preferences.interests.all()) if preferences else []
    return {
        'onboarding_status': preferences.onboarding_status if preferences else 'pending',
        'subjects': [term_data(t) for t in terms if t.kind == 'subject'],
        'topics': [term_data(t) for t in terms if t.kind in ('topic', 'area')],
        'alerts_enabled': preferences.alerts_enabled if preferences else False,
        'history_enabled': preferences.history_enabled if preferences else False,
        'alert_frequency': 'instant',
    }


# Suggestions only; every subject remains available regardless of department.
DEPARTMENT_FIELDS = {
    'computer': ['Computer Science'], 'cse': ['Computer Science'],
    'electrical': ['Engineering', 'Computer Science'],
    'mechanical': ['Engineering', 'Materials Science'],
    'civil': ['Engineering', 'Environmental Science'],
    'chemical': ['Chemical Engineering', 'Chemistry'],
    'chemistry': ['Chemistry', 'Chemical Engineering'],
    'physics': ['Physics and Astronomy'], 'mathematics': ['Mathematics'],
    'biochemical': ['Biochemistry, Genetics and Molecular Biology', 'Chemical Engineering'],
    'biological': ['Biochemistry, Genetics and Molecular Biology'],
    'management': ['Business, Management and Accounting', 'Economics, Econometrics and Finance'],
    'humanities': ['Arts and Humanities', 'Social Sciences'],
    'textile': ['Engineering', 'Materials Science'],
}


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def vocabulary(request):
    kind = request.query_params.get('kind', 'subject')
    if kind not in ('subject', 'topic'):
        return Response({'detail': 'Choose subjects or research topics.'}, status=400)
    terms = AcademicTerm.objects.filter(active=True)
    query = request.query_params.get('q', '').strip()[:150]
    if kind == 'subject':
        terms = terms.filter(kind='subject')
    else:
        terms = terms.filter(kind__in=['topic', 'area'] if query else ['area'], parent__active=True)
    parent_ids = request.query_params.getlist('subject')
    if parent_ids:
        terms = terms.filter(parent_id__in=parent_ids[:5])
    elif kind == 'topic':
        return Response({'count': 0, 'results': [], 'next_offset': None, 'needs_subject': True})
    try:
        offset = int(request.query_params.get('offset', 0))
        if offset < 0:
            raise ValueError
    except ValueError:
        return Response({'detail': 'Invalid page offset.'}, status=400)
    department = str(request.user.identity.directory.get('department', '')).casefold()
    suggested = {field for key, fields in DEPARTMENT_FIELDS.items() if key in department for field in fields}
    if query:
        ranked = [(term, match) for term in terms if (match := search_match(term, query))]
        ranked.sort(key=lambda pair: (-pair[1]['score'], pair[0].kind != 'area', len(display_label(pair[0])), pair[0].pk))
        seen, unique = set(), []
        for term, match in ranked:
            key = normalize(display_label(term))
            if key not in seen:
                seen.add(key)
                unique.append((term, match))
        ranked = unique
        count = len(ranked)
        results = [dict(term_data(term), match={key: value for key, value in match.items() if key != 'score'}) for term, match in ranked[:8]]
    elif kind == 'subject':
        rows = sorted(terms, key=lambda t: (t.label not in suggested, display_label(t), t.pk))
        count = len(rows)
        results = [dict(term_data(t), suggested=t.label in suggested) for t in rows]
    else:
        count = terms.count()
        results = [term_data(t) for t in area_suggestions(terms)]
    return Response({'count': count, 'results': results, 'next_offset': None,
                     'refine_search': bool(query and count > len(results))})



class PreferencesInput(serializers.Serializer):
    subject_ids = serializers.ListField(child=serializers.CharField(max_length=80), max_length=5)
    topic_ids = serializers.ListField(child=serializers.CharField(max_length=80), max_length=15)
    alerts_enabled = serializers.BooleanField()
    history_enabled = serializers.BooleanField()
    onboarding_status = serializers.ChoiceField(choices=['completed', 'skipped'])

    def validate(self, data):
        subjects, topics = data['subject_ids'], data['topic_ids']
        if len(set(subjects)) != len(subjects) or len(set(topics)) != len(topics):
            raise serializers.ValidationError('Choose each interest only once.')
        if data['onboarding_status'] == 'completed' and not subjects:
            raise serializers.ValidationError('Choose at least one subject, or skip for now.')
        if data['onboarding_status'] == 'skipped' and (subjects or topics or data['alerts_enabled'] or data['history_enabled']):
            raise serializers.ValidationError('Skipping must not enable preferences or save selections.')
        if AcademicTerm.objects.filter(pk__in=subjects, kind='subject', active=True).count() != len(subjects):
            raise serializers.ValidationError('One or more subjects are unavailable. Refresh and try again.')
        if AcademicTerm.objects.filter(pk__in=topics, kind__in=['topic', 'area'], active=True, parent_id__in=subjects).count() != len(topics):
            raise serializers.ValidationError('Research interests must belong to your selected subjects.')
        return data


@api_view(['GET', 'PUT'])
@permission_classes([IsAuthenticated])
def preferences(request):
    identity = request.user.identity
    if request.method == 'PUT':
        form = PreferencesInput(data=request.data)
        if not form.is_valid():
            return Response({'detail': ' '.join(str(error) for errors in form.errors.values() for error in errors)}, status=400)
        data = form.validated_data
        with transaction.atomic():
            Identity.objects.select_for_update().get(pk=identity.pk)
            profile, _ = Personalization.objects.get_or_create(identity=identity)
            for key in ('alerts_enabled', 'history_enabled', 'onboarding_status'):
                setattr(profile, key, data[key])
            profile.save()
            profile.interests.set(data['subject_ids'] + data['topic_ids'])
        from .services import user_data
        return Response({'user': user_data(identity)})
    return Response(personalization_data(identity))


class SuggestionInput(serializers.Serializer):
    label = serializers.CharField(max_length=200, trim_whitespace=True)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def suggest_topic(request):
    form = SuggestionInput(data=request.data)
    if not form.is_valid():
        return Response({'detail': 'Enter a topic name of up to 200 characters.'}, status=400)
    MissingTopicRequest.objects.get_or_create(identity=request.user.identity, label=form.validated_data['label'], reviewed=False)
    return Response({'detail': 'Your suggestion has been saved for librarian review.'}, status=201)
