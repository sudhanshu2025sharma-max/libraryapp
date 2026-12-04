from django.core.management.base import BaseCommand, CommandError
from apps.library_api.koha import KohaError
from apps.discovery.koha_index import sync_catalogue


class Command(BaseCommand):
    help = 'Import Koha bibliography into the local search index. Interrupted imports resume automatically.'

    def add_arguments(self, parser):
        parser.add_argument('--batch-size', type=int, default=1000)
        parser.add_argument('--restart', action='store_true', help='Start a new scan instead of resuming an interrupted one.')

    def handle(self, *args, **options):
        try:
            count = sync_catalogue(options['batch_size'], options['restart'],
                progress=lambda count, cursor: self.stdout.write(f'Indexed {count} Koha records; cursor {cursor}.'))
        except (KohaError, ValueError) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(self.style.SUCCESS(f'Koha catalogue ready: {count} searchable records.'))
