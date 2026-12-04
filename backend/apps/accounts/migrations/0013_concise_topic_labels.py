from django.db import migrations


def seed(apps, schema_editor):
    Term = apps.get_model('accounts', 'AcademicTerm')
    for identifier, label, aliases in [
        ('T10181', 'Natural language processing', ['NLP', 'Language processing']),
        ('T10048', 'Particle physics', ['High energy physics']),
        ('T10360', 'Fluid dynamics', ['Turbulent flows', 'Fluid mechanics']),
        ('T10317', 'Database systems', ['Databases', 'Database queries']),
        ('T11166', 'Analytic number theory', ['Number theory']),
        ('T12549', 'Object detection', ['Image detection']),
    ]:
        Term.objects.filter(pk=identifier, display_name='').update(display_name=label, aliases=aliases)


class Migration(migrations.Migration):
    dependencies = [('accounts', '0012_academicterm_coverage_updated_at_and_more')]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
