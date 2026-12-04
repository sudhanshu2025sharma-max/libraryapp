from apps.administration.tests_support import staff_login
from datetime import timedelta
from unittest.mock import patch, Mock
from django.test import TestCase, override_settings
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient
from .models import Identity, DeviceSession, OAuthAttempt, Registration
from .services import digest, new_session, user_data


class AuthTests(TestCase):
    def setUp(self):
        self.identity = Identity.objects.create(user=get_user_model().objects.create_user('test:iitd'), subject='student', entry_number='2024CS10001', directory={'full_name': 'Test Student', 'email': 'test@iitd.ac.in', 'department': 'CS', 'course': 'B.Tech', 'entry_number': '2024CS10001', 'user_id': 'student'})
        self.client = APIClient()

    def test_device_limit_and_revocation(self):
        first = new_session(self.identity)
        for _ in range(3): new_session(self.identity)
        self.assertEqual(DeviceSession.objects.filter(identity=self.identity).count(), 3)
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + first)
        self.assertIn(self.client.get('/api/auth/me/').status_code, (401, 403))

    @patch('apps.media_store.forms.generate')
    def test_registration_requires_confirmation_and_blocks_duplicate(self, generate):
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + new_session(self.identity))
        data = self.identity.directory.copy()
        self.assertEqual(self.client.post('/api/auth/register/', data, format='json').status_code, 400)
        from apps.media_store.models import PatronFile
        for kind in ('photo', 'signature'):
            PatronFile.objects.create(identity=self.identity, kind=kind, bucket='test', object_key=kind, content_type='image/jpeg', size=1)
        from apps.accounts.models import CourseMapping, PatronCategory
        PatronCategory.objects.get_or_create(code='UG', defaults={'description':'Undergraduate'})
        CourseMapping.objects.update_or_create(course='btech', defaults={'category':'UG'})
        data.update(confirmed=True, category='FACULTY', mobile_number='+919876543210', date_of_birth='2000-01-01', gender='prefer_not_to_say', hostel_address='Not applicable', address='New Delhi', personal_email='personal@example.test')
        self.assertEqual(self.client.post('/api/auth/register/', data, format='json').status_code, 201)
        self.assertEqual(Registration.objects.get(identity=self.identity).category, 'UG')
        self.assertEqual(self.client.post('/api/auth/register/', data, format='json').status_code, 409)

    def test_expiry_is_local_and_never_grants_pending_borrowing(self):
        self.assertFalse(user_data(self.identity)['borrowing_allowed'])
        self.identity.valid_till = timezone.localdate() - timedelta(days=1)
        self.identity.patron_id = '1'
        self.assertEqual(user_data(self.identity)['membership_status'], 'expired')

    @override_settings(OAUTH_BASE_URL='http://provider', OAUTH_CLIENT_ID='test', OAUTH_CLIENT_SECRET='secret', OAUTH_REDIRECT_URI='http://callback')
    def test_state_and_one_time_poll(self):
        self.assertEqual(self.client.get('/api/auth/callback/?state=unknown&code=x').status_code, 400)
        start = self.client.post('/api/auth/start/').json()
        attempt = OAuthAttempt.objects.get(poll_digest=digest(start['poll_token']))
        attempt.identity = self.identity
        attempt.save()
        data = {'poll_token': start['poll_token']}
        self.assertIn('token', self.client.post('/api/auth/poll/', data).json())
        self.assertEqual(self.client.post('/api/auth/poll/', data).status_code, 400)


    def test_personal_details_validation(self):
        from .validation import validate_additional
        with self.assertRaises(ValueError):
            validate_additional({'mobile_number': 'abc'})

    def test_dashboard_requires_staff(self):
        self.assertEqual(self.client.get('/admin/').status_code, 302)
        self.client.force_login(self.identity.user)
        self.assertEqual(self.client.get('/admin/').status_code, 302)
        self.identity.user.is_staff = True
        self.identity.user.save()
        staff_login(self.client, self.identity.user)
        response = self.client.get('/admin/')
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'Registration review')

    @patch('apps.accounts.membership.koha_request')
    def test_membership_resolves_once_and_uses_local_cache(self, koha):
        from .membership import resolve
        koha.return_value = [{'patron_id': 42, 'cardnumber': self.identity.entry_number, 'expiry_date': '2030-01-01', 'category_id': 'TEST'}]
        resolve(self.identity)
        self.identity.refresh_from_db()
        resolve(self.identity)
        self.assertEqual(koha.call_count, 1)
        self.assertEqual(self.identity.patron_id, '42')
        self.assertTrue(user_data(self.identity)['borrowing_allowed'])

    @patch('apps.accounts.membership.koha_request')
    def test_provision_links_existing_patron_without_create(self, koha):
        from .membership import provision
        koha.return_value = [{'patron_id': 42, 'cardnumber': self.identity.entry_number, 'expiry_date': '2030-01-01'}]
        reg = Registration.objects.create(identity=self.identity, status='approved_sync_pending')
        provision(reg)
        self.assertEqual(koha.call_count, 1)
        reg.refresh_from_db()
        self.assertEqual(reg.status, 'active')

    @patch('apps.accounts.institution.secrets.token_urlsafe', return_value='expected-state')
    @patch('apps.accounts.institution.requests.Session')
    def test_native_login_rejects_wrong_state(self, session, _state):
        from .institution import authenticate, SignInError
        provider = session.return_value.__enter__.return_value
        provider.get.return_value.text = ''
        provider.post.return_value.headers = {'Location': 'http://callback/?code=test&state=wrong'}
        with self.assertRaises(SignInError):
            authenticate('student', 'not-persisted')

    @patch('apps.accounts.institution.requests.Session')
    def test_email_lookup_rejects_unrelated_provider_fallback(self, session):
        from .institution import authenticate, SignInError
        provider = session.return_value.__enter__.return_value
        provider.get.return_value.json.return_value = {'email': 'other@iitd.ac.in', 'user_id': 'other'}
        with self.assertRaises(SignInError):
            authenticate('missing@iitd.ac.in', 'not-persisted')
        provider.post.assert_not_called()

    def test_profile_updates_without_changing_membership(self):
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + new_session(self.identity))
        response=self.client.patch('/api/auth/me/', {'display_name':'Asha', 'personal_email':'asha@example.test', 'usage_consent':False}, format='json')
        self.assertEqual(response.status_code,200)
        self.identity.refresh_from_db()
        self.assertEqual(self.identity.profile['display_name'],'Asha')
        self.assertEqual(self.identity.entry_number,'2024CS10001')
        self.assertEqual(response.json()['user']['personalization']['onboarding_status'], 'pending')
        self.assertEqual(self.client.patch('/api/auth/me/', {'research_interests': 'free text'}, format='json').status_code, 400)
        response=self.client.patch('/api/auth/me/', {'valid_till':'2099-01-01'}, format='json')
        self.assertEqual(response.status_code,400)

    def test_profile_rejects_invalid_contact_information(self):
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + new_session(self.identity))
        self.assertEqual(self.client.patch('/api/auth/me/',{'personal_email':'invalid'},format='json').status_code,400)


class KohaResolutionTests(TestCase):
    @patch('apps.accounts.membership.lookup')
    def test_negative_lookup_expires_and_links_staff_created_patron(self, lookup):
        from .membership import resolve
        identity = Identity.objects.create(
            user=get_user_model().objects.create_user('koha-cache-test'),
            subject='koha-cache-test', entry_number='TEST123',
            koha_checked_at=timezone.now() - timedelta(hours=7),
        )
        lookup.return_value = {
            'patron_id': 42, 'cardnumber': 'TEST123', 'expiry_date': '2030-01-01',
        }
        resolve(identity)
        self.assertEqual(identity.patron_id, '42')
        resolve(identity)
        lookup.assert_called_once()

    @patch('apps.accounts.membership.resolve')
    @patch('apps.accounts.institution.authenticate')
    def test_unavailable_koha_does_not_claim_new_user_has_no_membership(self, authenticate, resolve):
        from .membership import KohaUnavailable
        authenticate.return_value = (
            {'entry_number': 'TEST999', 'email': 'test@example.test', 'full_name': 'Test User'},
            'koha-unavailable-test',
        )
        resolve.side_effect = KohaUnavailable()
        response = APIClient().post(
            '/api/auth/login/',
            {'identifier': 'koha-unavailable-test', 'password': 'test-password'},
            format='json',
        )
        self.assertEqual(response.status_code, 503)
        self.assertNotIn('token', response.data)
