from django.core.management.base import BaseCommand
from django.utils import timezone
from datetime import timedelta

from ...models import GuestWindow, SearchCache


class Command(BaseCommand):
    help = 'Remove discovery cache/leases unused for 30 days and guest windows unused for one day.'

    def handle(self, *args, **options):
        now = timezone.now()
        cache_count, _ = SearchCache.objects.filter(touched_at__lt=now - timedelta(days=30)).delete()
        window_count, _ = GuestWindow.objects.filter(updated_at__lt=now - timedelta(days=1)).delete()
        self.stdout.write(f'Removed {cache_count} cache rows and {window_count} guest windows.')
