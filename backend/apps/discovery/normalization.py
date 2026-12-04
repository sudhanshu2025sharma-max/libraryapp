"""Map inspected browser JSON and documented official API fields to plain data."""
import hashlib
import html
import re
from html.parser import HTMLParser
from urllib.parse import urlsplit


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def text(value, limit=2000):
    if not isinstance(value, (str, int, float)) or isinstance(value, bool):
        return ''
    parser = PlainText()
    parser.feed(str(value)[:20000])
    return ' '.join(html.unescape(''.join(parser.parts)).split())[:limit]


def strings(value, object_field=None):
    values = value if isinstance(value, list) else [value]
    return list(dict.fromkeys(filter(None, (
        text(item.get(object_field)) if isinstance(item, dict) and object_field else text(item)
        for item in values
    ))))[:30]


def first(value):
    values = strings(value)
    return values[0] if values else ''


def safe_url(value):
    value = first(value)
    try:
        parts = urlsplit(value)
        if parts.scheme not in ('https', 'http') or not parts.hostname or parts.username or parts.password:
            return None
        # Resource resolvers are allowed; the discovery search interface is not.
        if parts.hostname.endswith('.summon.serialssolutions.com') and not re.match(r'^/(?:2\.0\.0/)?link/', parts.path):
            return None
        return value
    except ValueError:
        return None


def boolean(value):
    if isinstance(value, list):
        value = value[0] if value else None
    if isinstance(value, bool):
        return value
    if value in ('true', 'false'):
        return value == 'true'
    return None


def normalize_document(doc, browser):
    def field(browser_name, api_name):
        return doc.get(browser_name if browser else api_name)

    title = first(field('full_title', 'Title')) or first(doc.get('title')) or first(doc.get('Title'))
    resource_type = first(field('content_type', 'ContentType')) or first(doc.get('ContentType'))
    kind = resource_type.casefold()
    category = ('ebook' if kind in ('ebook', 'e-book', 'electronic book') else
                'book' if kind == 'book' else 'conference' if 'conference' in kind else
                'article' if 'article' in kind else 'journal' if kind == 'journal' else 'other')
    year = first(field('publication_years', 'PublicationYear'))
    if not year:
        match = re.search(r'(?:18|19|20|21)\d{2}', first(field('publication_date', 'PublicationDate')))
        year = match.group() if match else ''
    authors = strings(field('authors', 'Author'), 'fullname' if browser else None)
    if not authors:
        alternate = doc.get('author_norm_author') or doc.get('author') or doc.get('Author')
        authors = strings(alternate)
        if not authors:
            authors = strings(alternate, 'name')
    if browser:
        authors += strings(doc.get('corporate_authors'), 'name')
    url = safe_url(doc.get('link'))
    if not url:
        for candidate in strings(field('uris', 'URI')):
            url = safe_url(candidate)
            if url:
                break
    identifier = first(field('id', 'ID'))
    return {
        'id': identifier or hashlib.sha256((title + (url or '')).encode()).hexdigest(),
        'title': title or None, 'authors': authors, 'year': year or None,
        'publisher': first(field('publisher', 'Publisher')) or None,
        'resource_type': resource_type or None, 'category': category,
        'source_title': first(field('publication_title', 'PublicationTitle')) or None,
        'isbns': strings(field('isbns', 'ISBN')), 'issns': strings(field('issns', 'ISSN')),
        'doi': first(field('doi', 'DOI')) or None,
        'description': (first(field('snippet', 'Snippet')) or
                        ' '.join(strings(field('abstracts', 'Abstract'), 'abstract' if browser else None)))[:1400] or None,
        'full_text': boolean(field('has_fulltext', 'hasFullText')),
        'in_holdings': boolean(field('in_holdings', 'inHoldings')),
        # Membership in a discovery index is never treated as shelf availability.
        'holdings_notes': strings(doc.get('library_notes')) if browser else [],
        'availability_id': first(field('availability_id', 'availabilityToken')) or None,
        'url': url,
    }


def normalize_response(raw, query, page, page_size, provider):
    from .providers import ProviderUnavailable, ProviderQueryError
    browser = provider in ('summon_browser', 'summon_page')
    if not isinstance(raw, dict):
        raise ProviderUnavailable('Unexpected response schema.')
    if raw.get('errors'):
        # Do not cache any error-bearing response, even if HTTP status was 200.
        errors = raw['errors']
        if isinstance(errors, list) and errors and all(
            isinstance(e, dict) and str(e.get('code', '')).startswith('4') for e in errors
        ):
            raise ProviderQueryError('Please simplify your search and try again.')
        raise ProviderUnavailable('Provider reported an error.')
    docs = raw.get('documents', raw.get('items'))
    total = raw.get('record_count', raw.get('recordCount')) if browser else raw.get('recordCount')
    pages = raw.get('page_count', raw.get('pageCount')) if browser else raw.get('pageCount')
    if pages is None and type(total) is int and total >= 0:
        pages = (total + page_size - 1) // page_size
    if (not isinstance(docs, list) or len(docs) > 100 or
            any(not isinstance(d, dict) for d in docs) or
            type(total) is not int or total < 0 or type(pages) is not int or pages < 0):
        raise ProviderUnavailable('Unexpected response schema.')
    query_meta = raw.get('query', {})
    if not isinstance(query_meta, dict):
        raise ProviderUnavailable('Unexpected query metadata.')
    actual_page = query_meta.get('page_number' if browser else 'pageNumber', page)
    if actual_page != page:
        raise ProviderQueryError('This results page is unavailable. Try the previous page.')
    # Keep the displayed navigation consistent with the endpoint's bounded range.
    accessible_pages = min(pages, 10000)
    return {'query': query, 'page': page, 'total': total,
            'results': [normalize_document(doc, browser) for doc in docs],
            'pagination': {'current_page': page, 'total_pages': accessible_pages,
                           'has_next': page < accessible_pages, 'has_previous': page > 1},
            'meta': {'source': provider}}
