from django.urls import path
from .views import search_view, availability_view, book_detail_view, book_availability_view, book_cover_view

urlpatterns = [path('search/', search_view, name='discovery-search')]
urlpatterns.append(path('availability/', availability_view, name='discovery-availability'))
urlpatterns += [path('books/<int:biblio_id>/', book_detail_view, name='discovery-book'),
                path('books/<int:biblio_id>/availability/', book_availability_view, name='discovery-book-availability')]

urlpatterns.append(path('books/<int:biblio_id>/cover/', book_cover_view, name='discovery-book-cover'))
