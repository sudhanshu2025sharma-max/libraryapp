"""Small, explainable interest suggestions and lexical search ranking."""
import re
import unicodedata

SUBJECT_LABELS = {
    'fields/11': 'Agriculture & biology', 'fields/12': 'Arts & humanities',
    'fields/13': 'Biochemistry & genetics', 'fields/14': 'Business & management',
    'fields/19': 'Earth & planetary science', 'fields/20': 'Economics & finance',
    'fields/24': 'Immunology & microbiology', 'fields/30': 'Pharmacology & toxicology',
    'fields/31': 'Physics & astronomy', 'fields/36': 'Health sciences',
}
AREA_LABELS = {
    '1703': 'Computational theory', '1704': 'Computer graphics & CAD',
    '1705': 'Computer networks', '1707': 'Computer vision', '1708': 'Computer hardware',
    '1709': 'Human–computer interaction', '1712': 'Software engineering',
    '2205': 'Civil & structural engineering', '2207': 'Control systems',
    '2208': 'Electrical & electronic engineering', '2209': 'Manufacturing engineering',
    '2213': 'Safety & reliability', '2215': 'Building & construction',
    '3106': 'Nuclear & particle physics', '3107': 'Atomic physics & optics',
    '3109': 'Statistical & nonlinear physics', '2607': 'Discrete mathematics',
    '1403': 'International business', '1405': 'Technology & innovation',
    '1407': 'People & organizations', '1408': 'Business strategy',
}
AREA_ALIASES = {
    '1702': ['AI', 'Artificial intelligence', 'Machine learning', 'ML'],
    '1704': ['CAD', 'Computer graphics'], '1705': ['Networking', 'Computer networks'],
    '1707': ['Computer vision', 'Image recognition'], '1709': ['HCI', 'User experience', 'UX'],
    '1712': ['Software development', 'Programming'], '2207': ['Control systems'],
    '3107': ['Quantum optics', 'Photonics'],
}
PRIORITY_AREAS = ['1702', '1712', '1707', '1705', '1709', '1710', '1711', '1708',
                  '2210', '2208', '2205', '2207', '2204', '2202', '2209', '2206']
QUERY_ALIASES = {
    'ai': 'artificial intelligence', 'ml': 'machine learning',
    'nlp': 'natural language processing', 'iot': 'internet of things',
    'hci': 'human computer interaction', 'cfd': 'computational fluid dynamics',
    'cad': 'computer aided design', 'llm': 'large language model',
}


def normalize(text):
    text = unicodedata.normalize('NFKD', str(text)).casefold()
    return ' '.join(re.findall(r'[^\W_]+', text, flags=re.UNICODE))


def display_label(term):
    if term.display_name:
        return term.display_name
    if term.kind == 'subject':
        return SUBJECT_LABELS.get(term.pk, term.label)
    if term.kind == 'area':
        return AREA_LABELS.get(term.pk.rsplit('/', 1)[-1], term.label)
    return term.label


def match_quality(query, value):
    """Require complete words, or word prefixes of at least three characters."""
    if value == query:
        return 3
    tokens, words = query.split(), value.split()
    if not tokens:
        return 0
    matches = lambda token, word: token == word or (len(token) >= 3 and word.startswith(token))
    if not all(any(matches(token, word) for word in words) for token in tokens):
        return 0
    return 2 if value.startswith(query) else 1


def search_match(term, query):
    original = normalize(query)
    queries = [original]
    if original in QUERY_ALIASES:
        queries.append(QUERY_ALIASES[original])
    best = None
    labels = list(dict.fromkeys([display_label(term), term.label]))
    for source, values in [('title', labels), ('keyword', [*term.aliases, *term.keywords])]:
        for position, value in enumerate(values):
            for needle in queries:
                quality = match_quality(needle, normalize(value))
                if not quality:
                    continue
                score = ({3: 100, 2: 90, 1: 80} if source == 'title' else {3: 75, 2: 65, 1: 55})[quality]
                if source == 'keyword':
                    # Earlier source keywords are more central to the cluster.
                    score += max(0, 10 - position) / 10
                candidate = {'score': score, 'label': 'Exact term' if quality == 3 else ('Topic title' if source == 'title' else 'Keyword match'),
                             'term': value, 'source': source}
                if source == 'keyword':
                    candidate['label'] = 'Exact keyword' if quality == 3 else 'Keyword match'
                if best is None or score > best['score']:
                    best = candidate
    return best


def area_suggestions(terms, limit=8):
    """Round-robin by subject, with a fixed small upper bound."""
    groups = {}
    for term in terms:
        key = term.pk.rsplit('/', 1)[-1]
        priority = PRIORITY_AREAS.index(key) if key in PRIORITY_AREAS else 100
        groups.setdefault(term.parent_id, []).append((priority, display_label(term), term))
    queues = [iter(sorted(group, key=lambda row: row[:2])) for _, group in sorted(groups.items())]
    output = []
    while queues and len(output) < limit:
        remaining = []
        for queue in queues:
            row = next(queue, None)
            if row:
                output.append(row[2])
                remaining.append(queue)
                if len(output) == limit:
                    break
        queues = remaining
    return output
