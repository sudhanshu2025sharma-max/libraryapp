from datetime import timedelta
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from apps.accounts.models import AcademicTerm, Identity, Personalization
from apps.accounts.services import new_session
from apps.library_api.models import Ebook
from .models import Resource, ResourceTopic, PipelineState, Arrival, Notification, Feedback
from .mapping import Mapper
from .pipeline import project_source, create_arrival, deliver_alerts, confirm_pending, refresh_coverage
from .recommendations import recommendations


class SDITests(TestCase):
    def setUp(self):
        self.identity = Identity.objects.create(user=get_user_model().objects.create_user('sdi-reader'), entry_number='SDI1', subject='SDI1')
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + new_session(self.identity))
        self.subject = AcademicTerm.objects.create(id='fields/17', kind='subject', label='Computer Science')
        self.area = AcademicTerm.objects.create(id='subfields/1702', kind='area', label='Artificial Intelligence', parent=self.subject, keywords=['Machine learning'])
        self.topic = AcademicTerm.objects.create(id='T10181', kind='topic', label='Natural Language Processing Techniques', display_name='Natural language processing', aliases=['NLP'], parent=self.subject, provenance={'subfield': {'id': '1702'}})
        self.profile = Personalization.objects.create(identity=self.identity, alerts_enabled=True, onboarding_status='completed')
        self.profile.interests.set([self.subject, self.area])

    def resource(self, identifier='ebook:1', **values):
        Ebook.objects.get_or_create(id=int(identifier.split(':')[-1]), defaults={'title':'Machine learning foundations', 'sort_title':'machine learning foundations', 'first_letter':'M', 'url':'https://example.test/book'})
        return Resource.objects.create(id=identifier, source='ebook', source_id=int(identifier.split(':')[-1]), kind='ebook', title='Machine learning foundations', fingerprint='f', work_key=identifier, state='available', first_available_at=timezone.now(), **values)

    def link(self, resource, term=None, **values):
        return ResourceTopic.objects.create(resource=resource, term=term or self.area, strength=95, evidence='Machine learning', method='subject_exact', alert_eligible=True, **values)

    def test_mapping_is_word_bounded_explainable_and_rolls_up(self):
        mapper = Mapper()
        matches = mapper.matches('Natural language processing: a guide', [])
        self.assertIn(self.topic.pk, matches)
        self.assertIn(self.area.pk, matches)
        self.assertIn(self.subject.pk, matches)
        self.assertTrue(matches[self.topic.pk][3])
        self.assertFalse(mapper.matches('Training chairs for the home', []))
        abstract = mapper.matches('A collection', [], 'This covers natural language processing.')
        self.assertFalse(abstract[self.topic.pk][3])

    def test_initial_projection_is_baseline_and_repeat_import_is_not_an_arrival(self):
        book = Ebook.objects.create(id=1, title='Machine learning', sort_title='machine learning', first_letter='M', subject='Artificial Intelligence', url='https://example.test/book')
        mapper = Mapper()
        project_source(Ebook.objects.all(), 'ebook', 'ebook', mapper)
        row = Resource.objects.get(pk='ebook:1')
        self.assertTrue(row.baseline)
        create_arrival(row)
        self.assertFalse(Arrival.objects.exists())
        book.title = 'Machine learning revised metadata'
        book.save()
        project_source(Ebook.objects.all(), 'ebook', 'ebook', mapper)
        create_arrival(Resource.objects.get(pk='ebook:1'))
        self.assertFalse(Arrival.objects.exists())

    def test_new_available_title_generates_one_event_and_grouped_private_alert(self):
        first = self.resource('ebook:1'); self.link(first)
        second = self.resource('ebook:2'); self.link(second)
        for row in [first, second, first]:
            create_arrival(row)
        deliver_alerts(); deliver_alerts()
        self.assertEqual(Arrival.objects.count(), 2)
        self.assertEqual(Notification.objects.filter(identity=self.identity).count(), 1)
        self.assertEqual(Notification.objects.get(identity=self.identity).arrivals.count(), 2)
        duplicate = self.resource('ebook:3')
        duplicate.work_key = first.work_key; duplicate.save()
        create_arrival(duplicate)
        self.assertEqual(Arrival.objects.count(), 2)

    def test_pending_order_and_stale_copy_status_never_generate_arrivals(self):
        row = self.resource('ebook:4'); row.kind='koha'; row.state='pending'; row.first_available_at=None; row.save()
        create_arrival(row)
        with patch('apps.discovery.koha_availability.book_availability', return_value={'checked_at': timezone.now().isoformat(), 'stale': True, 'items': [{'label':'Available in library'}]}):
            confirm_pending()
        row.refresh_from_db(); self.assertEqual(row.state, 'pending')
        row.readiness_checked_at=None; row.save()
        with patch('apps.discovery.koha_availability.book_availability', return_value={'checked_at': timezone.now().isoformat(), 'stale': False, 'items': [{'label':'Available in library'}]}):
            confirm_pending()
        row.refresh_from_db(); self.assertEqual(row.state, 'available')
        create_arrival(row); self.assertEqual(Arrival.objects.count(), 1)

    def test_parent_fallback_is_labeled_and_does_not_alert_narrow_interest(self):
        row = self.resource(); self.link(row, self.subject)
        result = recommendations(self.identity)
        self.assertTrue(result[0]['fallback'])
        self.assertEqual(result[0]['reason'], 'More in Computer Science')
        create_arrival(row); deliver_alerts()
        self.assertFalse(Notification.objects.exists())

    def test_alerts_require_opt_in_and_do_not_replay_for_new_subscribers(self):
        row = self.resource(); self.link(row); create_arrival(row)
        self.profile.alerts_enabled=False; self.profile.save(); deliver_alerts()
        self.assertFalse(Notification.objects.exists())
        self.profile.alerts_enabled=True; self.profile.save(); deliver_alerts()
        self.assertFalse(Notification.objects.exists())

    def test_hidden_resources_are_suppressed_across_duplicate_copies_and_can_be_undone(self):
        first=self.resource(); self.link(first)
        duplicate=self.resource('ebook:2'); duplicate.work_key=first.work_key; duplicate.save(); self.link(duplicate)
        response=self.client.put(f'/api/sdi/resources/{first.pk}/feedback/', {'preference':'hidden'}, format='json')
        self.assertEqual(response.status_code,200)
        self.assertEqual(recommendations(self.identity),[])
        self.client.put(f'/api/sdi/resources/{first.pk}/feedback/', {'preference':'neutral'}, format='json')
        self.assertEqual(len(recommendations(self.identity)),1)
        self.assertEqual(self.profile.interests.count(),2)

    def test_saved_resources_survive_session_and_are_private(self):
        row=self.resource(); self.link(row)
        self.client.put(f'/api/sdi/resources/{row.pk}/feedback/', {'saved':True}, format='json')
        self.client.credentials(HTTP_AUTHORIZATION='Token '+new_session(self.identity))
        self.assertEqual(len(self.client.get('/api/sdi/feed/?view=saved').json()['results']),1)
        other=Identity.objects.create(user=get_user_model().objects.create_user('sdi-other'),entry_number='SDI2',subject='SDI2')
        self.client.credentials(HTTP_AUTHORIZATION='Token '+new_session(other))
        self.assertEqual(self.client.get('/api/sdi/feed/?view=saved').json()['results'],[])

    def test_notification_read_is_owned_and_inactive_resources_are_excluded(self):
        row=self.resource(); self.link(row); create_arrival(row); deliver_alerts()
        note=Notification.objects.get()
        self.assertEqual(self.client.patch(f'/api/sdi/notifications/{note.pk}/',{},format='json').status_code,200)
        self.assertEqual(self.client.get('/api/sdi/notifications/').json()['unread_count'],0)
        other=Identity.objects.create(user=get_user_model().objects.create_user('sdi-stranger'),entry_number='SDI3',subject='SDI3')
        self.client.credentials(HTTP_AUTHORIZATION='Token '+new_session(other))
        self.assertEqual(self.client.get(f'/api/sdi/notifications/{note.pk}/').status_code,404)
        row.active=False;row.save()
        self.assertEqual(recommendations(self.identity),[])

    def test_coverage_counts_distinct_works_and_removes_inactive_records(self):
        first=self.resource();self.link(first)
        second=self.resource('ebook:2');second.work_key=first.work_key;second.save();self.link(second)
        refresh_coverage();self.area.refresh_from_db()
        self.assertEqual(self.area.resource_count,1)
        Resource.objects.all().update(active=False)
        refresh_coverage();self.area.refresh_from_db();self.assertEqual(self.area.resource_count,0)

    def test_guests_cannot_access_profile_feed_feedback_or_alerts(self):
        row=self.resource();self.client.credentials()
        for path in ['/api/sdi/feed/','/api/sdi/notifications/',f'/api/sdi/resources/{row.pk}/']:
            self.assertIn(self.client.get(path).status_code,[401,403])

    def test_staff_labels_and_aliases_preserve_original_ids(self):
        from apps.administration.tests_support import staff_login
        staff=get_user_model().objects.create_user('sdi-librarian',is_staff=True)
        self.client.credentials();staff_login(self.client,staff)
        response=self.client.post('/admin/interest-labels/',{'term':self.topic.pk,'display_name':'Language technology','aliases':'NLP\nLanguage processing','summary':'Methods for working with human language.'})
        self.assertEqual(response.status_code,302)
        self.topic.refresh_from_db()
        self.assertEqual(self.topic.label,'Natural Language Processing Techniques')
        self.assertEqual(self.topic.aliases,['NLP','Language processing'])

    def test_source_suppression_is_immediate_before_the_next_worker_cycle(self):
        row=self.resource();self.link(row)
        self.assertEqual(len(recommendations(self.identity)),1)
        Ebook.objects.filter(pk=row.source_id).update(is_active=False)
        self.assertEqual(recommendations(self.identity),[])
        self.assertEqual(self.client.get(f'/api/sdi/resources/{row.pk}/').status_code,404)

    def test_feedback_and_save_state_are_consistent_across_duplicate_records(self):
        first=self.resource();self.link(first)
        other=self.resource('ebook:2');other.work_key=first.work_key;other.save();self.link(other)
        self.client.put(f'/api/sdi/resources/{first.pk}/feedback/',{'saved':True},format='json')
        self.assertTrue(recommendations(self.identity)[0]['saved'])
        self.client.put(f'/api/sdi/resources/{other.pk}/feedback/',{'saved':False},format='json')
        self.assertEqual(recommendations(self.identity,saved=True),[])
        self.client.put(f'/api/sdi/resources/{first.pk}/feedback/',{'preference':'hidden'},format='json')
        self.client.put(f'/api/sdi/resources/{other.pk}/feedback/',{'preference':'neutral'},format='json')
        self.assertEqual(len(recommendations(self.identity)),1)

    def test_saved_resource_pages_are_complete_and_non_overlapping(self):
        for index in range(1,36):
            row=self.resource(f'ebook:{index}')
            Feedback.objects.create(identity=self.identity,resource=row,saved=True)
        first=self.client.get('/api/sdi/feed/?view=saved').json()
        second=self.client.get('/api/sdi/feed/?view=saved&offset=30').json()
        self.assertEqual(len(first['results']),30)
        self.assertEqual(len(second['results']),5)
        self.assertFalse(set(row['id'] for row in first['results'])&set(row['id'] for row in second['results']))

    def test_hidden_arrivals_do_not_leave_empty_unread_notification_badges(self):
        row=self.resource();self.link(row);create_arrival(row);deliver_alerts()
        self.client.put(f'/api/sdi/resources/{row.pk}/feedback/',{'preference':'hidden'},format='json')
        notes=self.client.get('/api/sdi/notifications/').json()
        self.assertEqual(notes['results'],[])
        self.assertEqual(notes['unread_count'],0)

    def test_quality_dashboard_requires_staff_and_shows_aggregate_feedback(self):
        from apps.administration.tests_support import staff_login
        self.assertEqual(self.client.get('/admin/sdi-quality/').status_code,302)
        staff=get_user_model().objects.create_user('quality-reviewer',is_staff=True)
        self.client.credentials();staff_login(self.client,staff)
        self.assertContains(self.client.get('/admin/sdi-quality/'),'Aggregate collection coverage')

    def test_isbn10_and_isbn13_copies_share_one_work_key(self):
        from .pipeline import work_key
        self.assertEqual(work_key('Algorithms','Author','0-262-03384-4'), work_key('Algorithms','Author','978-0-262-03384-8'))
        self.assertEqual(work_key('Algorithms','Author','978-0-262-03384-8; 0-262-03384-4'), work_key('Algorithms','Author','9780262033848'))

    def test_recommendations_expose_the_selected_match_evidence_and_cover_path(self):
        row=self.resource();row.isbn='9780262033848';row.save();self.link(row)
        data=self.client.get('/api/sdi/feed/').json()['results'][0]
        self.assertEqual(data['match']['term_id'],self.area.pk)
        self.assertEqual(data['match']['evidence'],'Machine learning')
        self.assertEqual(data['match']['method'],'subject_exact')
        self.assertEqual(data['cover_url'],'/api/ebooks/1/cover/')
        self.assertNotIn('score',data['match'])

    def test_saved_shelf_does_not_claim_a_personalized_match(self):
        row=self.resource();Feedback.objects.create(identity=self.identity,resource=row,saved=True)
        data=self.client.get('/api/sdi/feed/?view=saved').json()['results'][0]
        self.assertEqual(data['reason'],'Saved by you')
        self.assertIsNone(data['match'])
