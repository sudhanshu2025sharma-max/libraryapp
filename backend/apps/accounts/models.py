from django.conf import settings
from django.db import models


class Identity(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    subject = models.CharField(max_length=150, unique=True)
    entry_number = models.CharField(max_length=80, unique=True)
    directory = models.JSONField(default=dict)
    profile = models.JSONField(default=dict)
    refreshed_at = models.DateTimeField(auto_now=True)
    valid_till = models.DateField(null=True, blank=True)
    koha_data = models.JSONField(default=dict)
    koha_checked_at = models.DateTimeField(null=True, blank=True)
    patron_id = models.CharField(max_length=80, blank=True)


class CourseMapping(models.Model):
    course = models.CharField(max_length=150, unique=True)
    category = models.CharField(max_length=100)


class Registration(models.Model):
    STATES = [(s, s.replace('_', ' ').title()) for s in ('pending', 'correction', 'rejected', 'approved_sync_pending', 'active')]
    identity = models.OneToOneField(Identity, on_delete=models.CASCADE)
    details = models.JSONField(default=dict)
    status = models.CharField(max_length=32, choices=STATES, default='pending')
    category = models.CharField(max_length=100, blank=True)
    manual_review = models.BooleanField(default=True)
    temporary_access = models.BooleanField(default=False)
    comment = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class SyncJob(models.Model):
    registration = models.OneToOneField(Registration, on_delete=models.CASCADE)
    attempts = models.PositiveIntegerField(default=0)
    next_attempt = models.DateTimeField()
    dead_letter = models.BooleanField(default=False)
    last_error = models.TextField(blank=True)


class DeviceSession(models.Model):
    identity = models.ForeignKey(Identity, on_delete=models.CASCADE)
    digest = models.CharField(max_length=64, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()


class OAuthAttempt(models.Model):
    state_digest = models.CharField(max_length=64, unique=True)
    poll_digest = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()
    identity = models.ForeignKey(Identity, null=True, on_delete=models.CASCADE)
    used = models.BooleanField(default=False)
    error = models.BooleanField(default=False)


class PatronCategory(models.Model):
    code = models.CharField(max_length=100, primary_key=True)
    description = models.CharField(max_length=200)

    class Meta:
        ordering = ['description']


class AccountRemoval(models.Model):
    entry_number = models.CharField(max_length=80)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)
    remove_app = models.BooleanField(default=True)
    remove_koha = models.BooleanField(default=False)
    remove_documents = models.BooleanField(default=False)
    status = models.CharField(max_length=20, default='pending')
    error = models.TextField(blank=True)
    completed = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)


class DashboardAccess(models.Model):
    subject = models.CharField(max_length=150, unique=True)
    enabled = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)


class AcademicTerm(models.Model):
    """Local OpenAlex vocabulary; labels may change, canonical IDs do not."""
    id = models.CharField(max_length=80, primary_key=True)
    kind = models.CharField(max_length=10, choices=[('subject', 'Subject'), ('topic', 'Research interest'), ('area', 'Research area')])
    label = models.CharField(max_length=300)
    display_name = models.CharField(max_length=100, blank=True)
    aliases = models.JSONField(default=list)
    summary = models.CharField(max_length=280, blank=True)
    resource_count = models.PositiveIntegerField(null=True, default=None)
    coverage_updated_at = models.DateTimeField(null=True)
    description = models.TextField(blank=True)
    parent = models.ForeignKey('self', null=True, blank=True, on_delete=models.PROTECT, related_name='topics')
    keywords = models.JSONField(default=list)
    provenance = models.JSONField(default=dict)
    active = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['label', 'id']
        indexes = [models.Index(fields=['kind', 'active', 'label'])]


class Personalization(models.Model):
    identity = models.OneToOneField(Identity, on_delete=models.CASCADE, related_name='personalization')
    interests = models.ManyToManyField(AcademicTerm, blank=True)
    onboarding_status = models.CharField(max_length=12, default='pending', choices=[('pending', 'Pending'), ('completed', 'Completed'), ('skipped', 'Skipped')])
    alerts_enabled = models.BooleanField(default=False)
    history_enabled = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)


class MissingTopicRequest(models.Model):
    identity = models.ForeignKey(Identity, on_delete=models.CASCADE)
    label = models.CharField(max_length=200)
    reviewed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
