"""Sequential durable worker. Supervise this process with the supplied systemd unit."""
import os
import sys
import time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django
django.setup()
from django.core.management import call_command
while True:
    try:
        call_command('process_membership_jobs')
    except Exception:
        import logging
        logging.exception('Membership worker failed; retrying on next cycle')
    time.sleep(5)
