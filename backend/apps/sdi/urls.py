from django.urls import path
from . import views
urlpatterns = [path('feed/', views.feed), path('resources/<str:identifier>/', views.resource_detail),
    path('resources/<str:identifier>/feedback/', views.feedback), path('notifications/', views.notifications),
    path('notifications/<int:pk>/', views.notification_detail)]
