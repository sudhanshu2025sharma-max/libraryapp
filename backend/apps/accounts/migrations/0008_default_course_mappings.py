import re
from django.db import migrations


def seed(apps, schema_editor):
    Mapping = apps.get_model('accounts','CourseMapping')
    Category = apps.get_model('accounts','PatronCategory')
    for row in Mapping.objects.all():
        key = re.sub(r'[^a-z0-9]','',row.course.casefold())
        if key and not Mapping.objects.filter(course=key).exclude(pk=row.pk).exists():
            row.course = key
            row.save(update_fields=['course'])
    for code,courses in [('UG',['DUAL','BTech']),('PG',['MSr','MBA','MTech']),('PHD',['Phd'])]:
        category = Category.objects.filter(code__iexact=code).first()
        if category:
            for course in courses:
                Mapping.objects.get_or_create(course=course.casefold(), defaults={'category':category.code})


class Migration(migrations.Migration):
    dependencies=[('accounts','0007_dashboardaccess')]
    operations=[migrations.RunPython(seed,migrations.RunPython.noop)]
