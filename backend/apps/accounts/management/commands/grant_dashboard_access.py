from django.core.management.base import BaseCommand
from apps.accounts.models import DashboardAccess


class Command(BaseCommand):
    help = 'Grant or revoke dashboard access for an exact Kerberos User ID.'
    def add_arguments(self, parser):
        parser.add_argument('user_id')
        parser.add_argument('--revoke', action='store_true')
    def handle(self, *args, **options):
        subject = options['user_id'].strip().casefold()
        if not subject or '@' in subject or len(subject) > 150:
            raise ValueError('Use the Kerberos User ID, not an email address.')
        DashboardAccess.objects.update_or_create(subject=subject, defaults={'enabled': not options['revoke']})
        self.stdout.write('Dashboard authorization updated.')
