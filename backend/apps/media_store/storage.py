import os
import io
from functools import lru_cache
from minio import Minio
from urllib3 import PoolManager, Timeout
BUCKETS = {'photo': 'patron-photos', 'signature': 'patron-signatures', 'membership_form': 'patron-membership-forms'}


@lru_cache
def client():
    return Minio(os.environ['MINIO_ENDPOINT'], access_key=os.environ['MINIO_ACCESS_KEY'], secret_key=os.environ['MINIO_SECRET_KEY'], secure=os.getenv('MINIO_SECURE', '0') == '1', http_client=PoolManager(timeout=Timeout(connect=3, read=15), retries=False))


def initialize():
    for bucket in BUCKETS.values():
        if not client().bucket_exists(bucket):
            client().make_bucket(bucket)


def save(identity, kind, data, content_type, extension):
    import re
    from .models import PatronFile
    # Use only the verified directory entry number, never submitted corrections.
    entry = identity.entry_number
    if entry in ('.', '..') or not re.fullmatch(r'[A-Za-z0-9._-]{1,80}', entry):
        raise ValueError('Invalid verified entry number for media storage.')
    key = f'{entry}/{kind}.{extension}'
    bucket = BUCKETS[kind]
    client().put_object(bucket, key, io.BytesIO(data), len(data), content_type=content_type)
    file, _ = PatronFile.objects.update_or_create(identity=identity, kind=kind, defaults={'bucket': bucket, 'object_key': key, 'content_type': content_type, 'size': len(data)})
    return file


def read(file):
    response = client().get_object(file.bucket, file.object_key)
    try:
        return response.read()
    finally:
        response.close()
        response.release_conn()
