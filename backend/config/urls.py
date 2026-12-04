from django.urls import include, path
from apps.accounts.views import callback
from apps.media_store.views import upload, download
urlpatterns = [path('callback/', callback), path('admin/', include('apps.administration.urls')), path('api/media/<str:kind>/upload/', upload), path('api/media/<str:kind>/', download), path('api/auth/', include('apps.accounts.urls')), path('api/', include('apps.library_api.urls'))]
urlpatterns.insert(0, path('api/discovery/', include('apps.discovery.urls')))

urlpatterns += [path('api/sdi/', include('apps.sdi.urls'))]
