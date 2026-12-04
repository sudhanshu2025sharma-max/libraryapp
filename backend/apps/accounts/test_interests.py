import json
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from django.contrib.auth import get_user_model
from django.core.management import call_command, CommandError
from django.test import TestCase
from rest_framework.test import APIClient
from .models import AcademicTerm, Identity, MissingTopicRequest, Personalization
from .services import new_session


class InterestTests(TestCase):
    def setUp(self):
        self.identity = Identity.objects.create(user=get_user_model().objects.create_user('interest-user'), subject='interest-user', entry_number='TEST1', directory={'department': 'Computer Science and Engineering'})
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + new_session(self.identity))
        self.subject = AcademicTerm.objects.create(id='fields/17', kind='subject', label='Computer Science')
        self.other = AcademicTerm.objects.create(id='fields/16', kind='subject', label='Chemistry')
        self.topic = AcademicTerm.objects.create(id='T10001', kind='topic', label='Language processing', parent=self.subject, keywords=['NLP', 'Natural language processing'])
        self.payload = {'subject_ids': [self.subject.pk], 'topic_ids': [self.topic.pk], 'alerts_enabled': True, 'history_enabled': False, 'onboarding_status': 'completed'}

    def test_save_persists_canonical_ids_and_survives_new_session(self):
        response = self.client.put('/api/auth/interests/', self.payload, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(set(Personalization.objects.get(identity=self.identity).interests.values_list('pk', flat=True)), {'fields/17', 'T10001'})
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + new_session(self.identity))
        data = self.client.get('/api/auth/me/').json()['user']['personalization']
        self.assertEqual(data['onboarding_status'], 'completed')
        self.assertFalse(data['history_enabled'])
        self.assertEqual(data['topics'][0]['keywords'], ['NLP', 'Natural language processing'])

    def test_invalid_update_does_not_replace_existing_preferences(self):
        self.client.put('/api/auth/interests/', self.payload, format='json')
        for change in ({'subject_ids': ['fields/999']}, {'subject_ids': [self.other.pk]}, {'topic_ids': ['free text']}, {'subject_ids': [self.subject.pk] * 6}, {'topic_ids': [self.topic.pk] * 2}, {'alerts_enabled': 'bad'}):
            response = self.client.put('/api/auth/interests/', {**self.payload, **change}, format='json')
            self.assertEqual(response.status_code, 400, change)
        self.assertEqual(Personalization.objects.get(identity=self.identity).interests.count(), 2)

    def test_topic_cannot_be_selected_when_inactive(self):
        self.topic.active = False
        self.topic.save()
        self.assertEqual(self.client.put('/api/auth/interests/', self.payload, format='json').status_code, 400)

    def test_skip_is_saved_without_consent_or_interests(self):
        payload = {'subject_ids': [], 'topic_ids': [], 'alerts_enabled': False, 'history_enabled': False, 'onboarding_status': 'skipped'}
        self.assertEqual(self.client.put('/api/auth/interests/', payload, format='json').status_code, 200)
        data = self.client.get('/api/auth/interests/').json()
        self.assertEqual(data['onboarding_status'], 'skipped')
        self.assertFalse(data['history_enabled'])
        self.assertEqual(data['subjects'], [])
        self.assertEqual(self.client.put('/api/auth/interests/', {**payload, 'history_enabled': True}, format='json').status_code, 400)

    def test_keyword_search_and_parent_filtering(self):
        data = self.client.get('/api/auth/interests/vocabulary/', {'kind': 'topic', 'q': 'NLP', 'subject': self.subject.pk}).json()
        self.assertEqual([t['id'] for t in data['results']], [self.topic.pk])
        self.assertEqual(self.client.get('/api/auth/interests/vocabulary/', {'kind': 'topic', 'subject': self.other.pk}).json()['count'], 0)
        self.assertEqual(self.client.get('/api/auth/interests/vocabulary/?offset=bad').status_code, 400)

    def test_department_only_changes_order_not_availability(self):
        rows = self.client.get('/api/auth/interests/vocabulary/').json()['results']
        self.assertEqual(rows[0]['id'], self.subject.pk)
        self.assertTrue(rows[0]['suggested'])
        self.assertEqual(len(rows), 2)

    def test_suggestions_are_deduplicated_and_never_selectable(self):
        for _ in range(2):
            self.assertEqual(self.client.post('/api/auth/interests/suggest/', {'label': 'Missing topic'}, format='json').status_code, 201)
        self.assertEqual(MissingTopicRequest.objects.count(), 1)
        self.assertFalse(AcademicTerm.objects.filter(label='Missing topic').exists())
        self.assertFalse(Personalization.objects.exists())

    def test_another_user_cannot_read_or_change_my_interests(self):
        self.client.put('/api/auth/interests/', self.payload, format='json')
        other = Identity.objects.create(user=get_user_model().objects.create_user('other-interest'), subject='other-interest', entry_number='TEST2')
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + new_session(other))
        self.assertEqual(self.client.get('/api/auth/interests/').json()['subjects'], [])
        self.client.put('/api/auth/interests/', {**self.payload, 'topic_ids': []}, format='json')
        self.assertEqual(Personalization.objects.get(identity=self.identity).interests.count(), 2)

    def test_guest_cannot_access_interest_endpoints(self):
        self.client.credentials()
        for url in ('/api/auth/interests/', '/api/auth/interests/vocabulary/'):
            self.assertIn(self.client.get(url).status_code, (401, 403))

    def test_import_stores_keywords_and_is_repeatable(self):
        row = {'id': 'T12345', 'display_name': 'Test Topic', 'description': 'Test description', 'keywords': [{'display_name': 'First keyword'}, {'display_name': 'First keyword'}], 'field': {'id': '17', 'display_name': 'Computer Science'}}
        with TemporaryDirectory() as directory:
            path = Path(directory) / 'topics.json'
            path.write_text(json.dumps([row]))
            for _ in range(2):
                call_command('import_academic_vocabulary', file=path, stdout=StringIO())
            topic = AcademicTerm.objects.get(pk='T12345')
            self.assertEqual(topic.keywords, ['First keyword'])
            self.assertEqual(topic.parent_id, 'fields/17')
            self.assertIn('sha256', topic.provenance)
            path.write_text(json.dumps([row, {**row, 'id': 'bad'}]))
            with self.assertRaises(CommandError):
                call_command('import_academic_vocabulary', file=path, stdout=StringIO())
            self.assertEqual(AcademicTerm.objects.filter(pk='T12345').count(), 1)

    def test_staff_queue_requires_staff_and_marks_suggestions_reviewed(self):
        from apps.administration.tests_support import staff_login
        suggestion = MissingTopicRequest.objects.create(identity=self.identity, label='Requested topic')
        self.assertEqual(self.client.get('/admin/topic-requests/').status_code, 302)
        staff = get_user_model().objects.create_user('topic-reviewer', is_staff=True)
        self.client.credentials()
        staff_login(self.client, staff)
        self.assertContains(self.client.get('/admin/topic-requests/'), 'Requested topic')
        self.assertEqual(self.client.post('/admin/topic-requests/', {'suggestion_id': 'invalid'}).status_code, 400)
        self.assertEqual(self.client.post('/admin/topic-requests/', {'suggestion_id': suggestion.pk}).status_code, 302)
        suggestion.refresh_from_db()
        self.assertTrue(suggestion.reviewed)
        self.assertFalse(AcademicTerm.objects.filter(label='Requested topic').exists())

    def test_app_removal_clears_preferences_but_keeps_document_identity(self):
        from apps.administration.tests_support import staff_login
        self.client.put('/api/auth/interests/', self.payload, format='json')
        MissingTopicRequest.objects.create(identity=self.identity, label='Personal research')
        staff = get_user_model().objects.create_user('removal-reviewer', is_staff=True)
        self.client.credentials()
        staff_login(self.client, staff)
        response = self.client.post(f'/admin/patrons/{self.identity.pk}/remove/', {'remove_app': True, 'confirm_entry': self.identity.entry_number})
        self.assertEqual(response.status_code, 302)
        self.identity.refresh_from_db()
        self.assertIsNone(self.identity.user_id)
        self.assertFalse(Personalization.objects.filter(identity=self.identity).exists())
        self.assertFalse(MissingTopicRequest.objects.filter(identity=self.identity).exists())

    def test_default_research_picker_is_bounded_and_never_dumps_topics(self):
        for index in range(20):
            AcademicTerm.objects.create(id=f'subfields/{index}', kind='area', label=f'Research area {index}', parent=self.subject)
        data = self.client.get('/api/auth/interests/vocabulary/', {'kind': 'topic', 'subject': self.subject.pk}).json()
        self.assertEqual(len(data['results']), 8)
        self.assertTrue(all(term['kind'] == 'area' for term in data['results']))
        self.assertIsNone(data['next_offset'])
        self.assertEqual(self.client.get('/api/auth/interests/vocabulary/?kind=topic').json()['results'], [])

    def test_exact_title_beats_keyword_and_short_query_does_not_match_substrings(self):
        exact = AcademicTerm.objects.create(id='T20001', kind='topic', label='Machine learning', parent=self.subject)
        AcademicTerm.objects.create(id='T20002', kind='topic', label='Training strategies', keywords=['Machine learning'], parent=self.subject)
        data = self.client.get('/api/auth/interests/vocabulary/', {'kind': 'topic', 'q': 'machine learning', 'subject': self.subject.pk}).json()
        self.assertEqual(data['results'][0]['id'], exact.pk)
        self.assertEqual(data['results'][0]['match']['label'], 'Exact term')
        self.assertEqual(data['results'][1]['match']['source'], 'keyword')
        no_substring = self.client.get('/api/auth/interests/vocabulary/', {'kind': 'topic', 'q': 'AI', 'subject': self.subject.pk}).json()
        self.assertEqual(no_substring['results'], [])

    def test_specific_search_is_bounded_and_requests_refinement(self):
        for index in range(20):
            AcademicTerm.objects.create(id=f'T30{index:03}', kind='topic', label=f'Robotics research {index}', parent=self.subject)
        data = self.client.get('/api/auth/interests/vocabulary/', {'kind': 'topic', 'q': 'robotics', 'subject': self.subject.pk}).json()
        self.assertEqual(len(data['results']), 8)
        self.assertTrue(data['refine_search'])
        self.assertIsNone(data['next_offset'])

    def test_familiar_research_area_saves_as_a_canonical_interest(self):
        area = AcademicTerm.objects.create(id='subfields/1702', kind='area', label='Artificial Intelligence', parent=self.subject)
        response = self.client.put('/api/auth/interests/', {**self.payload, 'topic_ids': [area.pk]}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.json()['user']['personalization']['topics'][0]['id'], area.pk)
        self.assertEqual(response.json()['user']['personalization']['topics'][0]['kind'], 'area')

    def test_search_collapses_duplicate_labels_and_prefers_the_familiar_area(self):
        area = AcademicTerm.objects.create(id='subfields/1707', kind='area', label='Computer Vision and Pattern Recognition', parent=self.subject)
        AcademicTerm.objects.create(id='T90001', kind='topic', label='Computer vision', parent=self.subject)
        data = self.client.get('/api/auth/interests/vocabulary/', {'kind': 'topic', 'q': 'computer vision', 'subject': self.subject.pk}).json()
        self.assertEqual([row['id'] for row in data['results']], [area.pk])
