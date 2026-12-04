from apps.accounts.models import DashboardAccess


def staff_login(client, user):
    subject = user.username.casefold()
    DashboardAccess.objects.update_or_create(subject=subject, defaults={'enabled':True})
    client.force_login(user)
    session = client.session
    session['kerberos_admin_subject'] = subject
    session.save()
