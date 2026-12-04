from collections import defaultdict
from apps.accounts.models import Personalization
from apps.accounts.interest_search import display_label
from .models import Resource, ResourceTopic, Feedback
from .visibility import live_resources


def suppressed_work_keys(identity):
    return set(Feedback.objects.filter(identity=identity, preference__in=['irrelevant', 'hidden']).values_list('resource__work_key', flat=True))


def resource_data(resource, reason='', fallback=False, feedback=None, matching=None):
    return {'id': resource.pk, 'kind': resource.kind, 'source_id': resource.source_id,
            'title': resource.title, 'author': resource.author, 'url': resource.url,
            'description': resource.description[:2000], 'reason': reason, 'fallback': fallback,
            'cover_url': (f'/api/discovery/books/{resource.source_id}/cover/?v=2' if resource.kind == 'koha' else f'/api/{"ebooks" if resource.kind == "ebook" else "new-arrivals"}/{resource.source_id}/cover/') if resource.isbn or resource.kind == 'arrival' else None,
            'match': {'term_id': matching.term_id, 'term_label': display_label(matching.term), 'method': matching.method, 'evidence': matching.evidence[:300]} if matching else None,
            'saved': bool(feedback and feedback.saved), 'preference': feedback.preference if feedback else 'neutral'}


def recommendations(identity, saved=False, limit=12):
    feedback_rows = list(Feedback.objects.filter(identity=identity).select_related('resource'))
    feedback_rows = list({row.resource.work_key: row for row in sorted(feedback_rows, key=lambda row: row.updated_at)}.values())
    feedback = {row.resource.work_key: row for row in feedback_rows}
    if saved:
        rows = [row for row in sorted(feedback_rows, key=lambda row: row.updated_at, reverse=True) if row.saved and row.resource.active]
        valid = set(live_resources().filter(pk__in=[row.resource_id for row in rows]).values_list('pk', flat=True))
        seen, result = set(), []
        for row in rows:
            if row.resource_id not in valid:
                continue
            if row.resource.work_key not in seen:
                seen.add(row.resource.work_key)
                result.append(resource_data(row.resource, 'Saved by you', feedback=row))
        return result[:limit]
    profile = Personalization.objects.filter(identity=identity).first()
    interests = list(profile.interests.filter(active=True)) if profile else []
    excluded = suppressed_work_keys(identity)
    if not interests:
        # Honest cold start: no inferred interests are claimed.
        rows = live_resources().exclude(work_key__in=excluded).order_by('-first_seen_at', 'id')[:60]
        result, seen = [], set()
        for row in rows:
            if row.work_key not in seen:
                seen.add(row.work_key)
                result.append(resource_data(row, 'Explore the library collection', feedback=feedback.get(row.work_key)))
        return result[:limit]
    term_ids = [term.pk for term in interests]
    narrowed_subjects = {term.parent_id for term in interests if term.kind != 'subject'}
    weights = defaultdict(int)
    positive = [row.resource_id for row in feedback_rows if row.preference == 'more' or row.saved]
    negative = [row.resource_id for row in feedback_rows if row.preference == 'irrelevant']
    for resource_id, term_id in ResourceTopic.objects.filter(resource_id__in=positive + negative).values_list('resource_id', 'term_id'):
        weights[term_id] += 8 if resource_id in positive else -6
    # Pre-ranked per-topic candidates, then a bounded per-user merge.
    links = []
    for term_id in term_ids:
        links.extend(ResourceTopic.objects.filter(term_id=term_id, resource__active=True)
            .exclude(resource__work_key__in=excluded).select_related('resource', 'term')
            .order_by('-strength', '-ranked_at', 'resource_id')[:40])
    visible = set(live_resources().filter(pk__in={link.resource_id for link in links}).values_list('pk', flat=True))
    candidates = {}
    for link in links:
        if link.resource_id not in visible:
            continue
        fallback = link.term.kind == 'subject' and link.term_id in narrowed_subjects
        base = 20 if fallback else (40 if link.term.kind == 'subject' else 100)
        score = base + link.strength + max(-12, min(16, weights[link.term_id]))
        reason = ('More in ' if fallback else 'Because you follow ') + display_label(link.term)
        value = (score, link.resource, reason, fallback, link.term.parent_id or link.term_id, link)
        prior = candidates.get(link.resource.work_key)
        if not prior or score > prior[0]:
            candidates[link.resource.work_key] = value
    ranked = sorted(candidates.values(), key=lambda row: (-row[0], -row[1].first_seen_at.timestamp(), row[1].pk))
    # Avoid a single subject consuming the first screen when several are followed.
    chosen, deferred, per_subject = [], [], defaultdict(int)
    cap = max(3, limit // max(1, len({row[4] for row in ranked})))
    for value in ranked:
        if per_subject[value[4]] < cap:
            chosen.append(value)
            per_subject[value[4]] += 1
        else:
            deferred.append(value)
    return [resource_data(row, reason, fallback, feedback.get(row.work_key), matching) for _, row, reason, fallback, _, matching in (chosen + deferred)[:limit]]
