"""Field-weighted lexical retrieval with cover-density/proximity ranking.

Exact tokens are preferred. Completion is a fallback on the final token only;
incidental abstract matches cannot displace bibliographic matches.
"""
import re
from django.contrib.postgres.search import SearchQuery, SearchRank, SearchVector
from django.db.models import Case, When, Value, IntegerField, TextField, Func
from django.db.models.fields.json import KeyTextTransform
from django.db.models.functions import Coalesce


def vectors():
    def meta(key):
        return Coalesce(KeyTextTransform(key, 'metadata'), Value(''), output_field=TextField())
    title = SearchVector('title', meta('subtitle'), config='simple', weight='A')
    # Include both printed and compact ISBNs so punctuation is immaterial.
    identifiers = Func(meta('isbn'), Value('[^0-9Xx]'), Value(''), Value('g'),
                       function='regexp_replace', output_field=TextField())
    core = title + SearchVector('author', meta('subjects'), meta('isbn'), identifiers,
                                config='simple', weight='B')
    full = core + SearchVector('publisher', meta('series_title'), config='simple', weight='C')
    full += SearchVector(meta('abstract'), meta('notes'), config='simple', weight='D')
    return dict(title_vector=title, core_vector=core, search_vector=full)


def ranked_books(base, query):
    words = re.findall(r'[^\W_]+', query.casefold(), re.UNICODE)
    if not words:
        return base.none()
    compact = re.sub(r'[-\s]', '', query)
    if re.fullmatch(r'(?:97[89]\d{10}|\d{9}[\dXx])', compact):
        words = [compact]
    exact = SearchQuery(' & '.join(words), search_type='raw', config='simple')
    # Use broad fields only when there is no match in title/author/subject/ISBN.
    candidates = base.filter(core_vector=exact)
    selected = exact
    if not candidates.exists():
        candidates = base.filter(search_vector=exact)
        if not candidates.exists() and len(words[-1]) >= 3:
            selected = SearchQuery(' & '.join(words[:-1] + [words[-1] + ':*']),
                                   search_type='raw', config='simple')
            candidates = base.filter(core_vector=selected)
            if not candidates.exists():
                candidates = base.filter(search_vector=selected)
    phrase = SearchQuery(' <-> '.join(words), search_type='raw', config='simple')
    return candidates.annotate(
        title_tier=Case(When(title__iexact=query.strip(), then=Value(3)),
                        When(title_vector=phrase, then=Value(2)),
                        When(title_vector=selected, then=Value(1)),
                        default=Value(0), output_field=IntegerField()),
        relevance=SearchRank('search_vector', selected, weights=[0.03, 0.1, 0.5, 1.0],
                             cover_density=True, normalization=2 | 32),
    ).order_by('-title_tier', '-relevance', 'sort_title', 'biblio_id')
