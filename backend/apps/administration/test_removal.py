from apps.administration.tests_support import staff_login
from unittest.mock import patch
from django.test import TestCase
from django.contrib.auth import get_user_model
from apps.accounts.models import Identity, DeviceSession, Registration, AccountRemoval
from apps.accounts.services import new_session
from apps.media_store.models import PatronFile


class RemovalTests(TestCase):
    def setUp(self):
        self.staff=get_user_model().objects.create_user('removal:staff',is_staff=True)
        self.user=get_user_model().objects.create_user('removal:user')
        self.identity=Identity.objects.create(user=self.user,subject='remove',entry_number='REMOVE001')
        staff_login(self.client, self.staff)
        self.url=f'/admin/patrons/{self.identity.pk}/remove/'
        self.file=PatronFile.objects.create(identity=self.identity,kind='photo',bucket='test',object_key='photo.jpg',size=1,content_type='image/jpeg')

    def test_app_removal_retains_documents_and_revokes_sessions(self):
        new_session(self.identity)
        response=self.client.post(self.url,{'remove_app':'on','confirm_entry':'REMOVE001'})
        self.assertEqual(response.status_code,302)
        self.identity.refresh_from_db()
        self.assertIsNone(self.identity.user_id)
        self.assertFalse(get_user_model().objects.filter(pk=self.user.pk).exists())
        self.assertFalse(DeviceSession.objects.filter(identity=self.identity).exists())
        self.assertTrue(PatronFile.objects.filter(pk=self.file.pk).exists())
        self.assertContains(self.client.get('/admin/documents/?q=REMOVE001'),'REMOVE001')

    @patch('apps.administration.removal.client')
    def test_documents_only_keeps_accounts(self, storage):
        self.client.post(self.url,{'remove_documents':'on','confirm_entry':'REMOVE001'})
        self.assertTrue(get_user_model().objects.filter(pk=self.user.pk).exists())
        self.assertFalse(PatronFile.objects.filter(identity=self.identity).exists())
        storage.return_value.remove_object.assert_called_once_with('test','photo.jpg')

    @patch('apps.administration.removal.lookup')
    @patch('apps.administration.removal.koha_request')
    def test_koha_failure_does_not_delete_app_or_documents(self, koha, lookup):
        from apps.accounts.membership import KohaUnavailable
        lookup.return_value={'patron_id':45,'cardnumber':'REMOVE001'};koha.side_effect=KohaUnavailable('Cannot delete patron with loans')
        self.client.post(self.url,{'remove_app':'on','remove_koha':'on','remove_documents':'on','confirm_entry':'REMOVE001'})
        self.assertTrue(get_user_model().objects.filter(pk=self.user.pk).exists())
        self.assertTrue(PatronFile.objects.filter(pk=self.file.pk).exists())
        self.assertEqual(AccountRemoval.objects.get(entry_number='REMOVE001',actor=self.staff).status,'failed')

    def test_wrong_confirmation_does_nothing(self):
        self.client.post(self.url,{'remove_app':'on','confirm_entry':'wrong'})
        self.assertTrue(get_user_model().objects.filter(pk=self.user.pk).exists())
        self.assertEqual(AccountRemoval.objects.filter(actor=self.staff).count(),0)

    def test_queue_is_paginated_and_uses_review_links(self):
        for index in range(100):
            u=get_user_model().objects.create_user(f'queue:{index}')
            identity=Identity.objects.create(user=u,subject=f'queue:{index}',entry_number=f'QUEUE{index:03}')
            Registration.objects.create(identity=identity,details={'full_name':f'Patron {index}'})
        page=self.client.get('/admin/?q=QUEUE&status=pending')
        self.assertEqual(page.context['page'].paginator.num_pages,5)
        self.assertEqual(len(page.context['page']),20)
        self.assertContains(page,'Review</a>',count=20)
        self.assertNotContains(page,'Verified institutional directory')

    @patch('apps.administration.removal.client')
    @patch('apps.administration.removal.koha_request')
    @patch('apps.administration.removal.lookup')
    def test_media_failure_after_koha_delete_preserves_app_and_invalidates_membership(self, lookup, koha, storage):
        from urllib3.exceptions import HTTPError
        lookup.return_value={'patron_id':45,'cardnumber':'REMOVE001'}
        storage.return_value.remove_object.side_effect=HTTPError('Storage unavailable')
        reg=Registration.objects.create(identity=self.identity,status='active')
        self.client.post(self.url,{'remove_app':'on','remove_koha':'on','remove_documents':'on','confirm_entry':'REMOVE001'})
        self.assertTrue(get_user_model().objects.filter(pk=self.user.pk).exists())
        reg.refresh_from_db()
        self.assertEqual(reg.status,'rejected')
        audit=AccountRemoval.objects.get(entry_number='REMOVE001')
        self.assertIn('koha',audit.completed)
        self.assertEqual(audit.status,'failed')
