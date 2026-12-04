from django.db import models
from django.utils import timezone


class Resource(models.Model):
    """Public local resource projection, independent of initial import or source edits."""
    id = models.CharField(max_length=150, primary_key=True)
    source = models.CharField(max_length=70, db_index=True)
    source_id = models.PositiveBigIntegerField()
    kind = models.CharField(max_length=12)
    title = models.TextField()
    author = models.TextField(blank=True)
    subjects = models.JSONField(default=list)
    description = models.TextField(blank=True)
    isbn = models.CharField(max_length=100, blank=True)
    work_key = models.CharField(max_length=150, db_index=True)
    url = models.URLField(max_length=2000, blank=True)
    active = models.BooleanField(default=True, db_index=True)
    fingerprint = models.CharField(max_length=64)
    state = models.CharField(max_length=16, default='pending')
    baseline = models.BooleanField(default=False)
    first_seen_at = models.DateTimeField(auto_now_add=True)
    first_available_at = models.DateTimeField(null=True)
    arrival_processed = models.BooleanField(default=False)
    readiness_checked_at = models.DateTimeField(null=True)
    mapped_version = models.CharField(max_length=64, blank=True)
    updated_at = models.DateTimeField(auto_now=True)


class ResourceTopic(models.Model):
    resource = models.ForeignKey(Resource, on_delete=models.CASCADE, related_name='topic_links')
    term = models.ForeignKey('accounts.AcademicTerm', on_delete=models.CASCADE, related_name='resource_links')
    strength = models.PositiveSmallIntegerField()
    ranked_at = models.DateTimeField(default=timezone.now)
    evidence = models.CharField(max_length=500)
    method = models.CharField(max_length=30)
    alert_eligible = models.BooleanField(default=False)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['resource', 'term'], name='sdi_resource_term_unique')]
        indexes = [models.Index(fields=['term', '-strength', '-ranked_at', 'resource'])]


class PipelineState(models.Model):
    source = models.CharField(max_length=70, primary_key=True)
    baseline_completed = models.BooleanField(default=False)
    cursor = models.PositiveBigIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)


class Arrival(models.Model):
    work_key = models.CharField(max_length=150, unique=True)
    resource = models.OneToOneField(Resource, on_delete=models.CASCADE)
    created_at = models.DateTimeField(auto_now_add=True)


class Notification(models.Model):
    identity = models.ForeignKey('accounts.Identity', on_delete=models.CASCADE)
    bucket = models.CharField(max_length=100)
    arrivals = models.ManyToManyField(Arrival)
    read_at = models.DateTimeField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['identity', 'bucket'], name='sdi_notification_bucket_unique')]
        ordering = ['-updated_at', '-pk']


class AlertDelivery(models.Model):
    identity = models.ForeignKey('accounts.Identity', on_delete=models.CASCADE)
    arrival = models.ForeignKey(Arrival, on_delete=models.CASCADE)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['identity', 'arrival'], name='sdi_alert_delivery_unique')]


class Feedback(models.Model):
    identity = models.ForeignKey('accounts.Identity', on_delete=models.CASCADE)
    resource = models.ForeignKey(Resource, on_delete=models.CASCADE)
    saved = models.BooleanField(default=False)
    preference = models.CharField(max_length=12, default='neutral', choices=[('neutral', 'Neutral'), ('more', 'More like this'), ('irrelevant', 'Not relevant'), ('hidden', 'Hidden')])
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['identity', 'resource'], name='sdi_feedback_unique')]
