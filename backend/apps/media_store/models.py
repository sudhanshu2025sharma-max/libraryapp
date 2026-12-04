from django.db import models
from apps.accounts.models import Identity


class PatronFile(models.Model):
    identity = models.ForeignKey(Identity, on_delete=models.CASCADE, related_name='files')
    kind = models.CharField(max_length=24, choices=[('photo', 'Photo'), ('signature', 'Signature'), ('membership_form', 'Membership form')])
    bucket = models.CharField(max_length=63)
    object_key = models.CharField(max_length=250)
    content_type = models.CharField(max_length=100)
    size = models.PositiveIntegerField()
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['identity', 'kind'], name='patron_file_kind_unique')]
