from django.db import models
from django.contrib.postgres.indexes import GinIndex
from django.contrib.postgres.search import SearchVectorField


class SearchCache(models.Model):
    # Durable across workers/restarts; expiry governs freshness, not deletion.
    key = models.CharField(max_length=64, primary_key=True)
    payload = models.JSONField(null=True)
    cached_at = models.DateTimeField(null=True)
    expires_at = models.DateTimeField(null=True, db_index=True)
    lease_token = models.CharField(max_length=32, blank=True)
    lease_until = models.DateTimeField(null=True)
    touched_at = models.DateTimeField(auto_now=True, db_index=True)


class GuestWindow(models.Model):
    # HMAC of canonical IP; raw addresses are not persisted.
    key = models.CharField(max_length=64, primary_key=True)
    timestamps = models.JSONField(default=list)
    updated_at = models.DateTimeField(auto_now=True, db_index=True)


class KohaCatalogueState(models.Model):
    source = models.CharField(max_length=64, primary_key=True)
    status = models.CharField(max_length=16, default='new')
    generation = models.CharField(max_length=32, blank=True)
    cursor = models.PositiveBigIntegerField(default=0)
    processed = models.PositiveIntegerField(default=0)
    last_started_at = models.DateTimeField(null=True)
    last_completed_at = models.DateTimeField(null=True)
    lease_token = models.CharField(max_length=32, blank=True)
    lease_until = models.DateTimeField(null=True)
    error_code = models.CharField(max_length=40, blank=True)


class KohaBook(models.Model):
    source = models.CharField(max_length=64)
    biblio_id = models.PositiveBigIntegerField()
    title = models.TextField()
    sort_title = models.CharField(max_length=250)
    author = models.TextField(blank=True)
    publisher = models.TextField(blank=True)
    metadata = models.JSONField(default=dict)
    search_text = models.TextField(blank=True)
    search_vector = SearchVectorField(null=True)
    core_vector = SearchVectorField(null=True)
    title_vector = SearchVectorField(null=True)
    active = models.BooleanField(default=True)
    generation = models.CharField(max_length=32)
    indexed_at = models.DateTimeField()
    availability = models.JSONField(null=True)
    availability_expires_at = models.DateTimeField(null=True)
    availability_lease = models.CharField(max_length=32, blank=True)
    availability_lease_until = models.DateTimeField(null=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['source', 'biblio_id'], name='discovery_koha_book_unique')]
        indexes = [GinIndex(fields=['core_vector'], name='discovery_koha_core_gin'),
                   GinIndex(fields=['title_vector'], name='discovery_koha_title_gin'),
                   GinIndex(fields=['search_vector'], name='discovery_koha_search_gin'),
                   models.Index(fields=['source', 'active', 'sort_title', 'biblio_id'], name='discovery_koha_order')]
