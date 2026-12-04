from functools import wraps
from datetime import timedelta
import requests
from django.contrib.auth import get_user_model, login, logout
from django.core.cache import cache
from django.shortcuts import render, redirect
from django.views.decorators.debug import sensitive_post_parameters
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST
from apps.accounts.institution import authenticate, SignInError
from apps.accounts.models import DashboardAccess


def staff_required(view):
    @wraps(view)
    @never_cache
    def wrapped(request, *args, **kwargs):
        subject = request.session.get('kerberos_admin_subject', '')
        if not (request.user.is_authenticated and request.user.is_active and request.user.is_staff and subject and DashboardAccess.objects.filter(subject=subject, enabled=True).exists()):
            return redirect('/admin/login/')
        return view(request, *args, **kwargs)
    return wrapped


@never_cache
@sensitive_post_parameters('password')
def sign_in(request):
    error = ''
    if request.method == 'POST':
        key = 'staff-login:' + request.META.get('REMOTE_ADDR', '')
        attempts = cache.get(key, 0)
        if attempts >= 10:
            error = 'Too many attempts. Please wait a minute before trying again.'
        else:
            cache.set(key, attempts + 1, 60)
            identifier = request.POST.get('username', '').strip()
            password = request.POST.get('password', '')
            try:
                if not identifier or not password or len(identifier) > 150 or len(password) > 1024:
                    raise SignInError('Enter your IIT Delhi User ID or Email and password.')
                profile, subject = authenticate(identifier, password)
                subject = subject.casefold()
                if not DashboardAccess.objects.filter(subject=subject, enabled=True).exists():
                    error = 'Your institutional account is verified but does not have dashboard access. Contact the library administrator.'
                else:
                    user, _ = get_user_model().objects.get_or_create(username='dashboard:' + subject, defaults={'is_staff': True})
                    if not user.is_active or not user.is_staff:
                        error = 'Dashboard access is restricted. Contact the library administrator.'
                    else:
                        user.email = profile.get('email', '')
                        user.first_name = profile.get('full_name', '')[:150]
                        if user.has_usable_password():
                            user.set_unusable_password()
                        user.save()
                        login(request, user, backend='django.contrib.auth.backends.ModelBackend')
                        request.session['kerberos_admin_subject'] = subject
                        request.session.set_expiry(24 * 60 * 60)
                        cache.delete(key)
                        return redirect('/admin/')
            except SignInError as exc:
                error = str(exc)
            except (requests.RequestException, ValueError, KeyError):
                error = 'Institutional sign-in is temporarily unavailable. Please try again.'
    return render(request, 'admin/login.html', {'error': error})


@require_POST
def sign_out(request):
    logout(request)
    return redirect('/admin/login/')
