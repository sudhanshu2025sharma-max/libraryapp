from datetime import timedelta
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from apps.accounts.models import SyncJob
from apps.accounts.membership import provision, KohaUnavailable


class Command(BaseCommand):
    help = 'Process one due Koha provisioning job, safely across concurrent workers.'

    def handle(self, *args, **options):
        with transaction.atomic():
            job = SyncJob.objects.select_for_update(skip_locked=True).select_related('registration__identity').filter(dead_letter=False, next_attempt__lte=timezone.now(), registration__status='approved_sync_pending').order_by('next_attempt', 'id').first()
            if not job:
                return
            try:
                provision(job.registration)
            except (KohaUnavailable, KeyError) as exc:
                job.last_error = str(exc)
                delays = [30, 120, 600]
                if job.attempts >= len(delays):
                    job.dead_letter = True
                    self.stderr.write('Koha provisioning failed after retries; review the dead-letter job in admin.')
                else:
                    job.next_attempt = timezone.now() + timedelta(seconds=delays[job.attempts])
                    job.attempts += 1
                job.save()
            else:
                job.delete()
                self.stdout.write('Membership synchronized with Koha.')
