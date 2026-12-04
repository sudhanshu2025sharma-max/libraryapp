import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR.parent / '.env')

SECRET_KEY = os.getenv('DJANGO_SECRET_KEY', 'prototype-local-only-change-before-deployment')
DEBUG = os.getenv('DJANGO_DEBUG', '1') == '1'
ALLOWED_HOSTS = os.getenv('DJANGO_ALLOWED_HOSTS', '127.0.0.1,localhost,10.0.2.2').split(',')

INSTALLED_APPS = [
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'rest_framework',
    'rest_framework.authtoken',
    'corsheaders',
    'apps.library_api',
    'apps.accounts',
    'apps.media_store',
    'apps.administration',
    'apps.discovery',
    'apps.sdi',
]
MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
]
ROOT_URLCONF = 'config.urls'
TEMPLATES = [{'BACKEND': 'django.template.backends.django.DjangoTemplates', 'DIRS': [BASE_DIR / 'templates'], 'APP_DIRS': True, 'OPTIONS': {'context_processors': ['django.template.context_processors.request', 'django.contrib.auth.context_processors.auth', 'django.contrib.messages.context_processors.messages']}}]
WSGI_APPLICATION = 'config.wsgi.application'
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        'LOCATION': 'library-app-prototype',
        'TIMEOUT': 300,
        'OPTIONS': {'MAX_ENTRIES': 500},
    }
}
WEBSITE_MEDIA_BASE_URL = os.getenv('WEBSITE_MEDIA_BASE_URL', '').strip()
AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': ['apps.accounts.authentication.InstitutionalSession', 'rest_framework.authentication.SessionAuthentication'],
    'DEFAULT_PERMISSION_CLASSES': ['rest_framework.permissions.AllowAny'],
    'DEFAULT_THROTTLE_CLASSES': [
        'rest_framework.throttling.AnonRateThrottle',
        'rest_framework.throttling.UserRateThrottle',
    ],
    'DEFAULT_THROTTLE_RATES': {'anon': '60/min', 'user': '120/min'},
}
CORS_ALLOWED_ORIGINS = ['http://localhost:8081', 'http://127.0.0.1:8081']
LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'Asia/Kolkata'
USE_TZ = True
STATIC_URL = 'static/'
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'



# PostgreSQL is the application database. No implicit SQLite fallback.
DATABASES = {'default': {
    'ENGINE': 'django.db.backends.postgresql',
    'NAME': os.getenv('DB_NAME', 'library_app'),
    'USER': os.getenv('DB_USER', 'library_app'),
    'PASSWORD': os.getenv('DB_PASSWORD', ''),
    'HOST': os.getenv('DB_HOST', '127.0.0.1'),
    'PORT': os.getenv('DB_PORT', '5432'),
}
}
OAUTH_BASE_URL = os.getenv('OAuth_Provider', '').rstrip('/')
OAUTH_CLIENT_ID = os.getenv('Client_ID', '')
OAUTH_CLIENT_SECRET = os.getenv('Client_Secret', '')
OAUTH_REDIRECT_URI = os.getenv('Redirect_URI', '')

from urllib.parse import urlparse
_callback_host = urlparse(OAUTH_REDIRECT_URI).hostname
if DEBUG and _callback_host and _callback_host not in ALLOWED_HOSTS:
    ALLOWED_HOSTS.append(_callback_host)

# Keep request spill files and project media on the expandable volume.
FILE_UPLOAD_TEMP_DIR = '/data/library-app/tmp'
FILE_UPLOAD_MAX_MEMORY_SIZE = 5242880
DATA_UPLOAD_MAX_MEMORY_SIZE = 7340032
MEDIA_ROOT = '/data/library-media'

STATIC_ROOT = BASE_DIR / 'staticfiles'

# Search the locally indexed Koha catalogue. Summon adapters remain optional.
DISCOVERY_PROVIDER = os.getenv('DISCOVERY_PROVIDER', 'koha')
SUMMON_BROWSER_ENABLED = os.getenv('SUMMON_BROWSER_ENABLED', '0') == '1'
SUMMON_BROWSER_URL = os.getenv('SUMMON_BROWSER_URL', 'https://iitd.summon.serialssolutions.com/api/search')
SUMMON_API_URL = os.getenv('SUMMON_API_URL', 'https://api.summon.serialssolutions.com/2.0.0/search')
SUMMON_ACCESS_ID = os.getenv('SUMMON_ACCESS_ID', '')
SUMMON_CLIENT_KEY = os.getenv('SUMMON_CLIENT_KEY', '')
SUMMON_SECRET_KEY = os.getenv('SUMMON_SECRET_KEY', '')
DISCOVERY_REDIS_URL = os.getenv('DISCOVERY_REDIS_URL', os.getenv('REDIS_URL', ''))
DISCOVERY_TRUSTED_PROXIES = [value.strip() for value in os.getenv('DISCOVERY_TRUSTED_PROXIES', '').split(',') if value.strip()]
SUMMON_PAGE_URL = os.getenv('SUMMON_PAGE_URL', 'https://iitd.summon.serialssolutions.com')
SUMMON_PAGE_PROXY = os.getenv('SUMMON_PAGE_PROXY', '')
# Only this source prefix maps Summon availability IDs to the configured Koha.
DISCOVERY_KOHA_SOURCE = os.getenv('DISCOVERY_KOHA_SOURCE', 'QD-')
