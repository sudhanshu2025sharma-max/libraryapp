from django.urls import path
from .auth import sign_in, sign_out
from .accounts_membership import dashboard, bulk_approve
from .mappings import course_mappings
from .documents import documents, bundle, asset
from .removal import remove_account, patrons
urlpatterns = [path('course-mappings/', course_mappings), path('accounts-membership/bulk-approve/', bulk_approve), path('patrons/', patrons), path('patrons/<int:identity_id>/remove/', remove_account), path('accounts-membership/<int:registration_id>/', dashboard), path('', dashboard, name='admin_dashboard'), path('login/', sign_in), path('logout/', sign_out), path('accounts-membership/', dashboard), path('documents/', documents), path('documents/<int:identity_id>/download/', bundle), path('assets/<str:section>/<str:filename>', asset)]

from .interests import topic_requests
urlpatterns += [path('topic-requests/', topic_requests)]
from .interests import vocabulary_labels
urlpatterns += [path('interest-labels/', vocabulary_labels)]
from .interests import sdi_quality
urlpatterns += [path('sdi-quality/', sdi_quality)]
