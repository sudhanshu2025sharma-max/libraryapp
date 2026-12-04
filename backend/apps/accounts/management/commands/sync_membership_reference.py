from django.core.management.base import BaseCommand
from apps.accounts.membership import koha_request
from apps.accounts.models import PatronCategory


class Command(BaseCommand):
    help = 'Explicitly refresh the local Koha patron category reference table.'

    def handle(self, *args, **options):
        rows = koha_request('GET', 'patron_categories', params={'_per_page': -1})
        for row in rows:
            PatronCategory.objects.update_or_create(code=row['patron_category_id'], defaults={'description': row.get('description') or row['patron_category_id']})
        self.stdout.write(f'Cached {len(rows)} patron categories.')
