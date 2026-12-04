from django.core.management.base import BaseCommand
from apps.media_store.storage import initialize


class Command(BaseCommand):
    help = 'Create the three private patron media buckets in MinIO.'

    def handle(self, *args, **options):
        initialize()
        self.stdout.write('Private patron media buckets are ready.')
