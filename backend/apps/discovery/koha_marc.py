"""Koha's supported MARC XML representation for JSON serialization failures."""
import re
import xml.etree.ElementTree as ET

from apps.library_api.koha import KohaError


def marc_biblios(payload):
    if not isinstance(payload, bytes) or b'<!DOCTYPE' in payload.upper():
        raise KohaError('Invalid MARC catalogue response.')
    try:
        root = ET.fromstring(payload)
    except ET.ParseError as exc:
        raise KohaError('Invalid MARC catalogue response.') from exc
    records = [root] if root.tag.rsplit('}', 1)[-1] == 'record' else root.findall('.//{*}record')
    output = []
    for record in records:
        def values(tag, code):
            return [sub.text.strip() for field in record.findall('{*}datafield') if field.get('tag') == tag
                    for sub in field.findall('{*}subfield') if sub.get('code') == code and sub.text and sub.text.strip()]
        def first(tag, code):
            data = values(tag, code)
            return data[0] if data else ''
        identifier = first('999', 'c')
        if not identifier.isdigit():
            raise KohaError('MARC response has no verified Koha bibliographic ID.')
        published = first('264', 'c') or first('260', 'c')
        year = re.search(r'(?:18|19|20|21)\d{2}', published)
        leader = record.findtext('{*}leader') or ''
        output.append({
            'biblio_id': int(identifier), 'title': first('245', 'a').rstrip(' /:;'),
            'subtitle': first('245', 'b').rstrip(' /:;'),
            'author': '; '.join(values('100', 'a') + values('110', 'a') + values('111', 'a') + values('700', 'a')),
            'publisher': first('264', 'b') or first('260', 'b'),
            'publication_place': first('264', 'a') or first('260', 'a'),
            'publication_year': year.group() if year else published,
            'isbn': '; '.join(values('020', 'a')), 'issn': '; '.join(values('022', 'a')),
            'edition_statement': first('250', 'a'), 'pages': first('300', 'a'),
            'material_size': first('300', 'c'), 'series_title': first('490', 'a') or first('830', 'a'),
            'abstract': '\n'.join(values('520', 'a')), 'notes': '\n'.join(values('500', 'a')),
            'subjects': values('650', 'a') + values('651', 'a'), 'url': first('856', 'u'),
            'serial': len(leader) > 7 and leader[7] == 's',
            # Koha's MARC21 OPAC suppression field. A flagged record remains
            # non-public exactly as with the JSON opac_suppressed property.
            'opac_suppressed': any(value not in ('0', 'false') for value in values('942', 'n')),
        })
    return output
