from django.urls import path
from . import views
urlpatterns = [path('login/', views.login), path('start/', views.start), path('callback/', views.callback), path('poll/', views.poll), path('me/', views.me), path('register/', views.register), path('logout/', views.logout)]

from . import interests
urlpatterns += [path('interests/vocabulary/', interests.vocabulary), path('interests/', interests.preferences), path('interests/suggest/', interests.suggest_topic)]
