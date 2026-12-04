from unittest.mock import patch
from django.test import TestCase
from django.contrib.auth import get_user_model
from apps.accounts.models import Identity, Registration, DashboardAccess, CourseMapping, PatronCategory, SyncJob
from apps.media_store.models import PatronFile
from .tests_support import staff_login


class MembershipControlTests(TestCase):
    def setUp(self):
        self.staff = get_user_model().objects.create_user('controls:staff',is_staff=True)
        staff_login(self.client,self.staff)
        self.category,_=PatronCategory.objects.get_or_create(code='UG',defaults={'description':'Undergraduate'})
        CourseMapping.objects.update_or_create(course='btech',defaults={'category':'UG'})

    def application(self, key, changed=False):
        user=get_user_model().objects.create_user('controls:'+key)
        directory={'full_name':'Test Patron','email':key+'@iitd.ac.in','department':'Computer Science','course':'B.Tech','entry_number':key,'user_id':key.lower()}
        identity=Identity.objects.create(user=user,subject=key.lower(),entry_number=key,directory=directory)
        details=directory.copy()
        if changed:details['department']='Changed department'
        reg=Registration.objects.create(identity=identity,details=details,status='pending',manual_review=False)
        for kind in ('photo','signature','membership_form'):
            PatronFile.objects.create(identity=identity,kind=kind,bucket='test',object_key=key+kind,content_type='image/jpeg',size=1)
        return reg

    def test_course_mapping_add_update_and_remove(self):
        self.client.post('/admin/course-mappings/',{'course':'B. Tech','category':'UG','action':'save'})
        self.assertEqual(CourseMapping.objects.get(course='btech').category,'UG')
        mapping=CourseMapping.objects.get(course='btech')
        self.client.post('/admin/course-mappings/',{'mapping_id':mapping.pk,'action':'delete'})
        self.assertFalse(CourseMapping.objects.filter(pk=mapping.pk).exists())

    def test_bulk_revalidates_and_skips_changed_or_missing_files(self):
        eligible=self.application('BULK001')
        changed=self.application('BULK002',changed=True)
        missing=self.application('BULK003')
        missing.identity.files.filter(kind='signature').delete()
        response=self.client.post('/admin/accounts-membership/bulk-approve/',{'registration_ids':[eligible.pk,changed.pk,missing.pk]})
        self.assertEqual(response.status_code,302)
        eligible.refresh_from_db();changed.refresh_from_db();missing.refresh_from_db()
        self.assertEqual(eligible.status,'approved_sync_pending')
        self.assertEqual(eligible.category,'UG')
        self.assertEqual(changed.status,'pending')
        self.assertEqual(missing.status,'pending')
        self.assertEqual(SyncJob.objects.filter(registration__in=[eligible,changed,missing]).count(),1)
        self.client.post('/admin/accounts-membership/bulk-approve/',{'registration_ids':[eligible.pk]})
        self.assertEqual(SyncJob.objects.filter(registration=eligible).count(),1)

    @patch('apps.administration.auth.authenticate')
    def test_kerberos_login_requires_explicit_dashboard_authorization(self, authenticate):
        self.client.logout()
        authenticate.return_value=({'email':'staff@iitd.ac.in','full_name':'Test Staff'},'staff01')
        response=self.client.post('/admin/login/',{'username':'staff01','password':'not-stored'})
        self.assertContains(response,'does not have dashboard access')
        DashboardAccess.objects.create(subject='staff01')
        self.assertEqual(self.client.post('/admin/login/',{'username':'staff01','password':'not-stored'}).status_code,302)
        self.assertEqual(self.client.get('/admin/').status_code,200)
        DashboardAccess.objects.filter(subject='staff01').update(enabled=False)
        self.assertEqual(self.client.get('/admin/').status_code,302)

    def test_local_password_session_is_not_dashboard_authentication(self):
        self.client.logout()
        self.client.force_login(self.staff)
        self.assertEqual(self.client.get('/admin/').status_code,302)

    @patch('apps.accounts.institution.authenticate')
    @patch('apps.accounts.membership.resolve')
    def test_deleted_app_account_can_sign_up_again(self, resolve, authenticate):
        reg=self.application('RETURN001')
        identity=reg.identity
        old_user=identity.user
        old_user.delete()
        authenticate.return_value=(identity.directory.copy(),identity.subject)
        from rest_framework.test import APIClient
        response=APIClient().post('/api/auth/login/',{'identifier':identity.subject,'password':'not-stored'},format='json')
        self.assertEqual(response.status_code,200)
        identity.refresh_from_db()
        self.assertIsNotNone(identity.user_id)
        self.assertFalse(Registration.objects.filter(identity=identity).exists())
        self.assertEqual(response.json()['user']['membership_status'],'registration_required')
