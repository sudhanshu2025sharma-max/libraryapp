from django.db import models


class NewArrival(models.Model):
    """Compact local copy of the website's public core_new_arrival records."""

    id = models.BigIntegerField(primary_key=True)
    title = models.TextField()
    author = models.TextField(blank=True)
    publisher = models.TextField(blank=True)
    publication_year = models.PositiveIntegerField(null=True, blank=True)
    isbn = models.CharField(max_length=50, blank=True)
    cover_image = models.CharField(max_length=255, blank=True)
    call_number = models.CharField(max_length=100, blank=True)
    category = models.TextField(blank=True)
    opac_link = models.URLField(max_length=500, blank=True)
    arrival_date = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    show_on_homepage = models.BooleanField(default=False)
    display_order = models.PositiveIntegerField(default=0)
    barcode = models.CharField(max_length=50, blank=True)
    edition = models.CharField(max_length=100, blank=True)
    full_call_number = models.CharField(max_length=100, blank=True)
    general_note = models.TextField(blank=True)
    index_info = models.TextField(blank=True)
    location = models.CharField(max_length=200, blank=True)
    physical_desc = models.CharField(max_length=500, blank=True)
    place_of_publication = models.CharField(max_length=200, blank=True)
    publisher_url = models.URLField(max_length=500, blank=True)
    series = models.CharField(max_length=500, blank=True)
    subject = models.TextField(blank=True)
    suggested_by = models.CharField(max_length=300, blank=True)
    opac_url = models.URLField(max_length=500, blank=True)

    class Meta:
        db_table = 'core_new_arrival'
        indexes = [
            models.Index(fields=['is_active', '-arrival_date', '-id'], name='arrival_list_idx'),
        ]


class Ebook(models.Model):
    """Local catalog projection; the API does not depend on the dump source."""

    id = models.BigIntegerField(primary_key=True)
    title = models.TextField()
    sort_title = models.TextField()
    first_letter = models.CharField(max_length=1)
    author = models.TextField(blank=True)
    publisher = models.TextField(blank=True)
    subject = models.TextField(blank=True)
    volume_edition = models.CharField(max_length=200, blank=True)
    year = models.CharField(max_length=50, blank=True)
    isbn = models.CharField(max_length=50, blank=True)
    isbn_normalized = models.CharField(max_length=20, blank=True, db_index=True)
    url = models.URLField(max_length=2000)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = 'library_ebook'
        indexes = [models.Index(fields=['is_active', 'first_letter', 'sort_title', 'id'], name='ebook_browse_idx')]


class EbookSubject(models.Model):
    name = models.CharField(max_length=200, primary_key=True)
    book_count = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = 'library_ebook_subject'
        ordering = ['-book_count', 'name']
