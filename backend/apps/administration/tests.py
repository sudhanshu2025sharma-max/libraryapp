from apps.administration.tests_support import staff_login
import io
import zipfile
from unittest.mock import patch
from django.test import TestCase
from django.contrib.auth import get_user_model
from apps.accounts.models import Identity, Registration, PatronCategory, SyncJob
from apps.media_store.models import PatronFile


class AdministrationTests(TestCase):
    def setUp(self):
        self.staff = get_user_model().objects.create_user('test:dashboard', password='TestStaff123!', is_staff=True)
        self.user = get_user_model().objects.create_user('test:documents')
        self.identity = Identity.objects.create(user=self.user, subject='documents', entry_number='DOCS001', directory={'full_name': 'Test Patron'})
        for kind in ('photo', 'signature', 'membership_form'):
            PatronFile.objects.create(identity=self.identity, kind=kind, bucket='test', object_key=kind, size=10, content_type='application/pdf' if kind == 'membership_form' else 'image/jpeg')

    def test_custom_login_and_staff_access(self):
        self.assertContains(self.client.get('/admin/login/'), 'Staff sign in')
        self.assertEqual(self.client.get('/admin/documents/').status_code, 302)
        self.client.force_login(self.user)
        self.assertEqual(self.client.get('/admin/documents/').status_code, 302)
        staff_login(self.client, self.staff)
        self.assertContains(self.client.get('/admin/'), 'Accounts &amp; membership')
        self.assertEqual(self.client.get('/admin/manage/').status_code, 404)

    def test_entry_search_displays_three_documents(self):
        staff_login(self.client, self.staff)
        response = self.client.get('/admin/documents/?q=docs001')
        self.assertContains(response, 'DOCS001')
        for kind in ('photo', 'signature', 'membership_form'):
            self.assertContains(response, '/api/media/' + kind + '/')
        self.assertNotContains(self.client.get('/admin/documents/?q=missing'), 'DOCS001')

    @patch('apps.administration.documents.read', return_value=b'document-content')
    def test_bundle_contains_all_three_and_is_private(self, read):
        staff_login(self.client, self.staff)
        response = self.client.get(f'/admin/documents/{self.identity.pk}/download/')
        self.assertEqual(response.status_code, 200)
        self.assertIn('no-store', response['Cache-Control'])
        with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
            self.assertEqual(set(archive.namelist()), {'DOCS001/photo.jpg', 'DOCS001/signature.jpg', 'DOCS001/membership_form.pdf'})

    def test_approval_queues_once_and_reject_requires_comment(self):
        staff_login(self.client, self.staff)
        category = PatronCategory.objects.create(code='UTEST', description='Test category')
        reg = Registration.objects.create(identity=self.identity, details={'full_name': 'Test Patron'})
        data = {'registration_id': reg.pk, 'action': 'rejected'}
        self.client.post('/admin/', data)
        reg.refresh_from_db()
        self.assertEqual(reg.status, 'pending')
        data.update(action='approve', category=category.code)
        self.client.post('/admin/', data)
        self.client.post('/admin/', data)
        self.assertEqual(SyncJob.objects.filter(registration=reg).count(), 1)

    def test_template_sources_cannot_be_downloaded(self):
        self.assertEqual(self.client.get('/admin/assets/accounts_membership/index.html').status_code, 404)
        self.assertEqual(self.client.get('/admin/assets/shared/admin.css').status_code, 200)
