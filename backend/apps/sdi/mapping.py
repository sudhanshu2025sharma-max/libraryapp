"""Conservative phrase mapping. Strengths are rule weights, not probabilities."""
from collections import defaultdict
from django.utils import timezone
import hashlib
import json
import re
from apps.accounts.models import AcademicTerm
from apps.accounts.interest_search import normalize, display_label
from .models import ResourceTopic

GENERIC = {'research', 'studies', 'analysis', 'applications', 'systems', 'model', 'models', 'data', 'design', 'methods', 'theory', 'management', 'development', 'science', 'technology', 'engineering', 'education', 'quality', 'health', 'programming', 'security', 'optimization'}


class Mapper:
    def __init__(self):
        self.terms = {term.pk: term for term in AcademicTerm.objects.filter(active=True)}
        payload = [(t.pk, t.label, t.display_name, t.aliases, t.keywords, t.parent_id) for t in self.terms.values()]
        self.version = hashlib.sha256(('rules-v2:' + json.dumps(payload, sort_keys=True)).encode()).hexdigest()
        self.exact = defaultdict(set)
        self.trie = {}
        keyword_owners = defaultdict(set)
        for term in self.terms.values():
            for phrase in term.keywords:
                keyword_owners[normalize(phrase)].add(term.pk)
        for term in self.terms.values():
            phrases = [(term.label, 'label'), (display_label(term), 'label')]
            phrases.extend((value, 'alias') for value in term.aliases)
            if term.kind == 'area':
                phrases.extend((value, 'alias') for value in term.keywords)
            elif term.kind == 'topic':
                phrases.extend((value, 'keyword') for value in term.keywords if len(keyword_owners[normalize(value)]) == 1)
            for phrase, origin in phrases:
                key = normalize(phrase)
                if not key:
                    continue
                self.exact[key].add(term.pk)
                words = key.split()
                # Single words only map exact subject headings; short acronyms never scan prose.
                if len(words) < 2 or len(key) < 8 or not any(word not in GENERIC for word in words):
                    continue
                if origin == 'keyword' and len(words) < 3:
                    continue
                node = self.trie
                for word in words:
                    node = node.setdefault(word, {})
                node.setdefault(None, set()).add((term.pk, origin))

    def phrases(self, text):
        words = normalize(text).split()
        for start in range(len(words)):
            node = self.trie
            for word in words[start:start + 14]:
                if word not in node:
                    break
                node = node[word]
                yield from node.get(None, ())

    def matches(self, title, headings, description=''):
        matches = {}
        def add(identifier, strength, method, evidence, eligible):
            if identifier not in self.terms:
                return
            prior = matches.get(identifier)
            if not prior or strength > prior[0]:
                matches[identifier] = (strength, method, evidence[:500], eligible)
        for heading in headings:
            key = normalize(heading)
            for identifier in self.exact.get(key, ()):
                # Ambiguous keyword aliases do not imply a specific research cluster.
                term = self.terms[identifier]
                if term.kind == 'topic' and key not in {normalize(term.label), normalize(display_label(term)), *map(normalize, term.aliases)}:
                    continue
                add(identifier, 100, 'subject_exact', heading, True)
            for identifier, origin in self.phrases(heading):
                add(identifier, 95 if origin != 'keyword' else 75, 'subject_phrase', heading, origin != 'keyword')
        for identifier, origin in self.phrases(title):
            add(identifier, 90 if origin != 'keyword' else 70, 'title_phrase', title, origin != 'keyword')
        # Abstract-only evidence supports discovery but never instant alerts.
        for identifier, _ in self.phrases(description[:12000]):
            add(identifier, 60, 'abstract_phrase', description[:200], False)
        for identifier, value in list(matches.items()):
            term = self.terms[identifier]
            area = term.provenance.get('subfield', {}).get('id') if term.kind == 'topic' else None
            if area:
                area = 'subfields/' + str(area).rstrip('/').rsplit('/', 1)[-1]
                add(area, value[0] - 2, 'topic_parent', value[2], value[3])
            if term.parent_id:
                add(term.parent_id, value[0] - 5, 'subject_parent', value[2], value[3])
        return matches

    def map(self, resource):
        matches = self.matches(resource.title, resource.subjects, resource.description)
        rows = [ResourceTopic(resource=resource, term_id=identifier, ranked_at=resource.first_available_at or resource.first_seen_at or timezone.now(), strength=value[0], method=value[1], evidence=value[2], alert_eligible=value[3]) for identifier, value in matches.items()]
        ResourceTopic.objects.filter(resource=resource).delete()
        ResourceTopic.objects.bulk_create(rows)
        resource.mapped_version = self.version
        resource.save(update_fields=['mapped_version'])
        return len(rows)
