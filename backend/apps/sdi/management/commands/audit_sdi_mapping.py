import csv
from django.core.management.base import BaseCommand
from django.db.models import Exists, OuterRef
from django.db.models.functions import MD5
from apps.sdi.models import Resource, ResourceTopic


class Command(BaseCommand):
    help = 'Export a deterministic stratified 100-record sample for mapping review.'

    def add_arguments(self, parser):
        parser.add_argument('--output', required=True)

    def handle(self, *args, **options):
        count = 0
        with open(options['output'], 'w', newline='') as stream:
            writer = csv.writer(stream)
            writer.writerow(['resource_id', 'kind', 'title', 'subjects', 'mapped_interest', 'method', 'rule_weight', 'alert_eligible', 'evidence', 'review_verdict'])
            for kind, size in [('koha', 25), ('ebook', 20), ('arrival', 5)]:
                for mapped in [True, False]:
                    rows = Resource.objects.filter(kind=kind, active=True).alias(has_mapping=Exists(ResourceTopic.objects.filter(resource_id=OuterRef('pk')))).filter(has_mapping=mapped)
                    for row in rows.annotate(sample=MD5('id')).order_by('sample')[:size]:
                        link = row.topic_links.select_related('term').order_by('-strength').first()
                        writer.writerow([row.pk, kind, row.title, '; '.join(row.subjects), link.term.label if link else '', link.method if link else 'unmapped', link.strength if link else '', link.alert_eligible if link else False, link.evidence if link else '', ''])
                        count += 1
        self.stdout.write(f'Exported {count} public resource mappings for review. Rule weights are not probabilities.')
