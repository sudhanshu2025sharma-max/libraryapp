import io
from unittest.mock import patch
from PIL import Image
from django.test import TestCase
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient
from apps.accounts.models import Identity, Registration
from apps.accounts.services import new_session
from .models import PatronFile


class MediaTests(TestCase):
    def setUp(self):
        self.identity = Identity.objects.create(user=get_user_model().objects.create_user('test:media'), subject='media', entry_number='MEDIA001')
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + new_session(self.identity))

    @patch('apps.media_store.storage.client')
    def test_image_is_reencoded_and_key_uses_verified_entry(self, storage):
        buffer = io.BytesIO()
        Image.new('RGB', (20, 20)).save(buffer, 'PNG')
        file = SimpleUploadedFile('../../unsafe.png', buffer.getvalue(), content_type='image/png')
        response = self.client.post('/api/media/photo/upload/', {'file': file}, format='multipart')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(PatronFile.objects.get(identity=self.identity,kind='photo').object_key, 'MEDIA001/photo.jpg')
        self.assertEqual(storage.return_value.put_object.call_args.args[:2], ('patron-photos', 'MEDIA001/photo.jpg'))

    def test_rejects_non_image(self):
        file = SimpleUploadedFile('fake.png', b'<script>bad</script>', content_type='image/png')
        self.assertEqual(self.client.post('/api/media/photo/upload/', {'file': file}, format='multipart').status_code, 400)

    def test_other_patron_file_is_not_visible(self):
        other = Identity.objects.create(user=get_user_model().objects.create_user('test:other'), subject='other', entry_number='OTHER001')
        PatronFile.objects.create(identity=other, kind='photo', bucket='test', object_key='other', content_type='image/jpeg', size=1)
        self.assertEqual(self.client.get('/api/media/photo/?identity=' + str(other.pk)).status_code, 404)

    @patch('apps.media_store.forms.save')
    def test_application_pdf_is_generated(self, save):
        from .forms import generate
        reg = Registration.objects.create(identity=self.identity, details={'full_name': 'Asha <Reader>', 'personal_email': 'a@example.test'})
        generate(reg)
        self.assertTrue(save.call_args.args[2].startswith(b'%PDF'))
        self.assertEqual(save.call_args.args[1], 'membership_form')
