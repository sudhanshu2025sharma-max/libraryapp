"""Respect source suppression immediately, even between projection cycles."""
from django.db.models import Q, Exists, OuterRef
from django.utils import timezone
from apps.discovery.koha_client import source_key
from apps.discovery.models import KohaBook
from apps.library_api.models import Ebook, NewArrival
from .models import Resource


def live_resources():
    koha = KohaBook.objects.filter(source=source_key(), active=True, biblio_id=OuterRef('source_id'))
    ebooks = Ebook.objects.filter(is_active=True, pk=OuterRef('source_id'))
    arrivals = NewArrival.objects.filter(is_active=True, pk=OuterRef('source_id')).filter(Q(arrival_date__isnull=True) | Q(arrival_date__lte=timezone.localdate()))
    return Resource.objects.filter(active=True).alias(koha_visible=Exists(koha), ebook_visible=Exists(ebooks), arrival_visible=Exists(arrivals)).filter(
        Q(kind='koha', source='koha:' + source_key(), koha_visible=True) |
        Q(kind='ebook', ebook_visible=True) |
        Q(kind='arrival', arrival_visible=True))
