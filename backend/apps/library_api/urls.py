from django.urls import path
from . import views
from . import new_arrivals
from . import ebooks

urlpatterns = [
    path('health/', views.health),
    path('koha/status/', views.koha_status),
    path('koha/libraries/', views.koha_libraries),
    path('new-arrivals/', new_arrivals.list_arrivals),
    path('new-arrivals/<int:arrival_id>/', new_arrivals.detail_arrival),
    path('new-arrivals/<int:arrival_id>/cover/', new_arrivals.arrival_cover),
    path('ebooks/', ebooks.list_ebooks),
    path('ebooks/overview/', ebooks.ebook_overview),
    path('ebooks/<int:ebook_id>/', ebooks.ebook_detail),
    path('ebooks/<int:ebook_id>/cover/', ebooks.ebook_cover),
]
