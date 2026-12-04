import time
from django.core.management.base import BaseCommand
from django.db import connection, close_old_connections
from apps.sdi.pipeline import run_pipeline


class Command(BaseCommand):
    help = 'Project public resources, map interests, detect genuine arrivals, and deliver grouped in-app SDI alerts.'

    def add_arguments(self, parser):
        parser.add_argument('--watch', action='store_true')
        parser.add_argument('--interval', type=int, default=120)
        parser.add_argument('--no-copy-check', action='store_true')

    def handle(self, *args, **options):
        while True:
            close_old_connections()
            with connection.cursor() as cursor:
                cursor.execute('SELECT pg_try_advisory_lock(73512061)')
                acquired = cursor.fetchone()[0]
            if acquired:
                try:
                    run_pipeline(progress=lambda kind, pk, changed: self.stdout.write(f'{kind}: scanned through {pk}, updated {changed}'), check_copies=not options['no_copy_check'])
                    self.stdout.write(self.style.SUCCESS('SDI cycle complete.'))
                finally:
                    with connection.cursor() as cursor:
                        cursor.execute('SELECT pg_advisory_unlock(73512061)')
            else:
                self.stdout.write('Another SDI cycle is running.')
            if not options['watch']:
                return
            time.sleep(max(30, options['interval']))
